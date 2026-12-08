import Anthropic from '@anthropic-ai/sdk';
import type { SecretsProvider } from '@devdigest/shared';
import OpenAI from 'openai';
import { isReasoningModel } from '../../../adapters/llm/openai.js';
import { PROVIDER_KEY_NAMES } from '../../../adapters/llm/provider-keys.js';
import { parseWithRepair, toJsonSchema } from '../../../platform/structured.js';
import type {
  BriefModel,
  CallFailureDetail,
  GenerateRequest,
  GenerateResult,
  Provider,
  Timer,
} from '../application/ports.js';
import { isReasoningOptionalModel, MAX_HTTP_REQUESTS } from '../domain/constants.js';
import { providerKeyMissing, type BriefFailureCause } from '../domain/errors.js';
import { BRIEF_SCHEMA_NAME, BriefAnswerSchema, toDomainAnswer } from './brief-answer.schema.js';

/** Above the 90 s rule on purpose: the SDK must never end a call before our own deadline does. */
const SDK_TIMEOUT_MS = 120_000;
/** Pause before the second and third request, through the injected timer. */
const BACKOFF_MS = [500, 1_500] as const;
const OPENROUTER_BASE_URL = 'https://openrouter.ai/api/v1';
const ANTHROPIC_TOOL = 'submit_brief';

interface Usage {
  tokensIn: number;
  tokensOut: number;
  costUsd: number | null;
}

type Attempt =
  | { ok: true; result: Extract<GenerateResult, { ok: true }> }
  | { ok: false; cause: BriefFailureCause; usage: Usage; detail?: CallFailureDetail };

/** Counts every HTTP request and tells whether the current one got response headers. */
class Transport {
  requests = 0;
  /** Requests started since `beginAttempt`. */
  private started = 0;
  private answered = false;

  constructor(private readonly base: typeof fetch) {}

  readonly fetch: typeof fetch = async (input, init) => {
    this.requests += 1;
    this.started += 1;
    const response = await this.base(input, init);
    this.answered = true;
    return response;
  };

  beginAttempt(): void {
    this.started = 0;
    this.answered = false;
  }

  /** True when a request was sent and failed before any response arrived. */
  get failedWithoutResponse(): boolean {
    return this.started > 0 && !this.answered;
  }
}

const NO_USAGE: Usage = { tokensIn: 0, tokensOut: 0, costUsd: null };

function statusOf(err: unknown): number | undefined {
  const status = (err as { status?: unknown } | null)?.status;
  return typeof status === 'number' ? status : undefined;
}

/**
 * The brief's own model transport. It is built to be countable and bounded,
 * which the shared `LLMProvider` adapters are not: a fresh SDK client per call
 * with `maxRetries: 0`, every HTTP request counted by a wrapping `fetch`, one
 * deadline over the whole call (retries and a slow body included) and at most
 * 3 requests, retrying only when no response arrived. Error messages carry no
 * provider text; the answer text never leaves this class.
 */
export class SdkBriefModelGateway implements BriefModel {
  constructor(
    private readonly deps: {
      secrets: SecretsProvider;
      fetch: typeof fetch;
      timer: Timer;
      estimateCost: (model: string, tokensIn: number, tokensOut: number) => number | null;
    },
  ) {}

  async ensureConfigured(provider: Provider): Promise<void> {
    await this.keyFor(provider);
  }

  async generate(req: GenerateRequest): Promise<GenerateResult> {
    const key = await this.keyFor(req.provider);
    const transport = new Transport(this.deps.fetch);
    const call = new AbortController();
    const settled = new AbortController();
    const timeout = (): GenerateResult => ({
      ok: false,
      cause: 'timeout',
      ...NO_USAGE,
      attempts: transport.requests,
    });

    const work: Promise<GenerateResult> = this.run(req, key, transport, call.signal).then(
      (attempt) =>
        attempt.ok
          ? { ...attempt.result, attempts: transport.requests }
          : {
              ok: false as const,
              cause: attempt.cause,
              ...attempt.usage,
              attempts: transport.requests,
              ...(attempt.detail ? { detail: attempt.detail } : {}),
            },
      () => ({
        ok: false as const,
        cause: 'provider_error' as const,
        ...NO_USAGE,
        attempts: transport.requests,
      }),
    );
    const deadline = this.deps.timer
      .after(req.deadlineMs, settled.signal)
      .then((elapsed) => (elapsed ? timeout() : new Promise<GenerateResult>(() => undefined)));
    try {
      const result = await Promise.race([work, deadline]);
      if (result.ok === false && result.cause === 'timeout') call.abort();
      return result;
    } finally {
      settled.abort();
    }
  }

  private async keyFor(provider: Provider): Promise<string> {
    const key = await this.deps.secrets.get(PROVIDER_KEY_NAMES[provider]);
    if (!key) throw providerKeyMissing(provider);
    return key;
  }

  /** Up to `MAX_HTTP_REQUESTS` requests, a retry only after a failure without any response. */
  private async run(
    req: GenerateRequest,
    key: string,
    transport: Transport,
    signal: AbortSignal,
  ): Promise<Attempt> {
    for (let n = 1; ; n++) {
      transport.beginAttempt();
      try {
        return await this.callOnce(req, key, transport.fetch, signal);
      } catch (err) {
        const retry = transport.failedWithoutResponse && !signal.aborted && n < MAX_HTTP_REQUESTS;
        if (!retry) {
          const status = statusOf(err);
          return {
            ok: false,
            cause: signal.aborted ? 'timeout' : 'provider_error',
            usage: NO_USAGE,
            ...(status === undefined ? {} : { detail: { status } }),
          };
        }
        const waited = await this.deps.timer.after(BACKOFF_MS[n - 1] ?? 1_500, signal);
        if (!waited) return { ok: false, cause: 'timeout', usage: NO_USAGE };
      }
    }
  }

  private callOnce(
    req: GenerateRequest,
    key: string,
    fetchImpl: typeof fetch,
    signal: AbortSignal,
  ): Promise<Attempt> {
    return req.provider === 'anthropic'
      ? this.callAnthropic(req, key, fetchImpl, signal)
      : this.callOpenAiCompatible(req, key, fetchImpl, signal);
  }

  private async callOpenAiCompatible(
    req: GenerateRequest,
    key: string,
    fetchImpl: typeof fetch,
    signal: AbortSignal,
  ): Promise<Attempt> {
    const openrouter = req.provider === 'openrouter';
    const client = new OpenAI({
      apiKey: key,
      ...(openrouter ? { baseURL: OPENROUTER_BASE_URL } : {}),
      maxRetries: 0,
      timeout: SDK_TIMEOUT_MS,
      fetch: fetchImpl,
    });
    const schema = toJsonSchema(BriefAnswerSchema, BRIEF_SCHEMA_NAME);
    const res = await client.chat.completions.create(
      {
        model: req.model,
        messages: [
          { role: 'system', content: req.system },
          { role: 'user', content: req.user },
        ],
        ...(isReasoningModel(req.model)
          ? { max_completion_tokens: req.maxTokens }
          : { max_tokens: req.maxTokens, temperature: 0 }),
        response_format: {
          type: 'json_schema',
          json_schema: { name: BRIEF_SCHEMA_NAME, schema: schema.schema, strict: true },
        },
        // OpenRouter: real cost in `usage.cost`, and only providers that honour the schema and the limit.
        ...(openrouter ? { usage: { include: true }, provider: { require_parameters: true } } : {}),
        // Models that reason by default would spend the output limit on it (AC-89).
        ...(openrouter && isReasoningOptionalModel(req.model)
          ? { reasoning: { effort: 'none' } }
          : {}),
      },
      { signal },
    );

    const tokensIn = res.usage?.prompt_tokens ?? 0;
    const tokensOut = res.usage?.completion_tokens ?? 0;
    const apiCost = (res.usage as { cost?: unknown } | null | undefined)?.cost;
    const usage: Usage = res.usage
      ? {
          tokensIn,
          tokensOut,
          costUsd:
            typeof apiCost === 'number'
              ? apiCost
              : this.deps.estimateCost(req.model, tokensIn, tokensOut),
        }
      : NO_USAGE;

    const choice = res.choices?.[0];
    if (!choice) return { ok: false, cause: 'provider_error', usage };
    const finishReason = choice.finish_reason ?? undefined;
    const detail = finishReason ? { finishReason } : undefined;
    if (finishReason === 'length') {
      return { ok: false, cause: 'invalid_answer', usage, ...(detail ? { detail } : {}) };
    }
    // Local repair only (fences, surrounding prose): never a second request.
    const parsed = parseWithRepair(BriefAnswerSchema, choice.message?.content ?? '');
    if (!parsed.ok) {
      return { ok: false, cause: 'invalid_answer', usage, ...(detail ? { detail } : {}) };
    }
    return this.success(toDomainAnswer(parsed.data), usage);
  }

  private async callAnthropic(
    req: GenerateRequest,
    key: string,
    fetchImpl: typeof fetch,
    signal: AbortSignal,
  ): Promise<Attempt> {
    const client = new Anthropic({
      apiKey: key,
      maxRetries: 0,
      timeout: SDK_TIMEOUT_MS,
      fetch: fetchImpl,
    });
    const schema = toJsonSchema(BriefAnswerSchema, BRIEF_SCHEMA_NAME);
    const res = await client.messages.create(
      {
        model: req.model,
        system: req.system,
        messages: [{ role: 'user', content: req.user }],
        max_tokens: req.maxTokens,
        temperature: 0,
        tools: [
          {
            name: ANTHROPIC_TOOL,
            description: `Return the result as ${BRIEF_SCHEMA_NAME}.`,
            input_schema: schema.schema as Anthropic.Tool.InputSchema,
          },
        ],
        tool_choice: { type: 'tool', name: ANTHROPIC_TOOL },
      },
      { signal },
    );

    const tokensIn = res.usage?.input_tokens ?? 0;
    const tokensOut = res.usage?.output_tokens ?? 0;
    const usage: Usage = res.usage
      ? { tokensIn, tokensOut, costUsd: this.deps.estimateCost(req.model, tokensIn, tokensOut) }
      : NO_USAGE;
    const finishReason = res.stop_reason ?? undefined;
    const detail = finishReason ? { finishReason } : undefined;
    if (finishReason === 'max_tokens') {
      return { ok: false, cause: 'invalid_answer', usage, ...(detail ? { detail } : {}) };
    }
    const toolUse = res.content?.find((b): b is Anthropic.ToolUseBlock => b.type === 'tool_use');
    if (!toolUse) return { ok: false, cause: 'provider_error', usage, ...(detail ? { detail } : {}) };
    const parsed = BriefAnswerSchema.safeParse(toolUse.input);
    if (!parsed.success) {
      return { ok: false, cause: 'invalid_answer', usage, ...(detail ? { detail } : {}) };
    }
    return this.success(toDomainAnswer(parsed.data), usage);
  }

  private success(answer: ReturnType<typeof toDomainAnswer>, usage: Usage): Attempt {
    return { ok: true, result: { ok: true, answer, ...usage, attempts: 0 } };
  }
}
