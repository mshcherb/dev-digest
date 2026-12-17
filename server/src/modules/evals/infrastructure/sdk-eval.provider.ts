import Anthropic from '@anthropic-ai/sdk';
import OpenAI from 'openai';
import type {
  ChatMessage,
  CompletionRequest,
  CompletionResult,
  LLMProvider,
  ModelInfo,
  StructuredRequest,
  StructuredResult,
} from '@devdigest/shared';
import { isReasoningModel } from '../../../adapters/llm/openai.js';
import { parseWithRepair, toJsonSchema } from '../../../platform/structured.js';
import type { ModelFailureReason, ModelUsage, ProviderName, Timer } from '../application/ports.js';
import {
  EVAL_ANTHROPIC_MAX_OUTPUT_TOKENS,
  EVAL_MAX_HTTP_REQUESTS,
  EVAL_MAX_INPUT_TOKENS,
  EVAL_MAX_OUTPUT_TOKENS,
} from '../domain/constants.js';
import { CountingTransport } from './counting-transport.js';

/** Above the 180 s case deadline on purpose: the SDK must never end a call before our own deadline does. */
const SDK_TIMEOUT_MS = 200_000;
/** Pause before the 2nd, 3rd, 4th and 5th request of one answer, through the injected timer. */
const BACKOFF_MS = [500, 1_500, 3_000, 5_000] as const;
/** Re-asks after the first ask, as in the review adapters. */
const MAX_REASKS = 2;
const OPENROUTER_BASE_URL = 'https://openrouter.ai/api/v1';
const NOT_SUPPORTED = 'SdkEvalProvider only implements completeStructured';

/**
 * A failed model call. Fixed text and a reason, never provider text, never a `cause`.
 * `aborted` is the case signal firing; the caller knows if that was its deadline.
 */
export class EvalModelError extends Error {
  constructor(readonly reason: ModelFailureReason) {
    super(`Eval model call failed: ${reason}.`);
    this.name = 'EvalModelError';
  }
}

/** What the calls of one case sent and cost so far. `costUsd` is the known part only. */
export interface ModelLedger {
  tokensIn: number;
  tokensOut: number;
  costUsd: number;
  unknownCost: boolean;
  /** HTTP requests sent, all answers of the case together. */
  requests: number;
}

export interface SdkEvalProviderOptions {
  provider: ProviderName;
  apiKey: string;
  /** The case signal: abort stops the request in flight and every later one. */
  signal: AbortSignal;
  timer: Timer;
  fetch: typeof fetch;
  estimateCost: (model: string, tokensIn: number, tokensOut: number) => number | null;
}

class Tally {
  tokensIn = 0;
  tokensOut = 0;
  cost = 0;
  /** A request may have been billed without a readable answer, or an answer had no price. */
  lost = false;
  usageSeen = false;
  requests = 0;

  get unknown(): boolean {
    return this.lost || (this.requests > 0 && !this.usageSeen);
  }
}

interface Turn {
  raw: string;
  /** Messages that follow an invalid answer, built the way the wire format of the provider needs. */
  next(reprompt: string): void;
}

function statusOf(err: unknown): number | undefined {
  const status = (err as { status?: unknown } | null)?.status;
  return typeof status === 'number' ? status : undefined;
}

const retryable = (status: number): boolean => status === 408 || status === 409 || status === 429 || status >= 500;

/**
 * The eval model transport: one instance per case. Built to be countable and bounded, which the
 * shared `LLMProvider` adapters are not: per model answer a fresh SDK client with `maxRetries: 0`,
 * every HTTP request counted by a wrapping `fetch`, at most 5 requests (first ask, re-asks and
 * transport retries together), and the case signal checked before every request. Request bodies
 * match the review adapters; only the output limit, the session id and the Anthropic re-ask differ.
 */
export class SdkEvalProvider implements LLMProvider {
  readonly id: ProviderName;
  private readonly total = new Tally();
  private inFlight = 0;

  constructor(private readonly opts: SdkEvalProviderOptions) {
    this.id = opts.provider;
    // A request in flight when the case is aborted may still be billed: say so at once.
    opts.signal.addEventListener(
      'abort',
      () => {
        if (this.inFlight > 0) this.total.lost = true;
      },
      { once: true },
    );
  }

  /** Public ledger; also correct after a call threw. */
  get ledger(): ModelLedger {
    const t = this.total;
    return { tokensIn: t.tokensIn, tokensOut: t.tokensOut, costUsd: t.cost, unknownCost: t.unknown, requests: t.requests };
  }

  /** The ledger as the engine reports it: cost null when unknown, 0 when nothing was sent. */
  get usage(): ModelUsage {
    const t = this.total;
    return { tokensIn: t.tokensIn, tokensOut: t.tokensOut, costUsd: t.unknown ? null : t.cost };
  }

  async listModels(): Promise<ModelInfo[]> {
    throw new Error(NOT_SUPPORTED);
  }
  async complete(_req: CompletionRequest): Promise<CompletionResult> {
    throw new Error(NOT_SUPPORTED);
  }
  async embed(_texts: string[]): Promise<number[][]> {
    throw new Error(NOT_SUPPORTED);
  }

  async completeStructured<T>(req: StructuredRequest<T>): Promise<StructuredResult<T>> {
    const chars = req.messages.reduce((n, m) => n + m.content.length, 0);
    if (chars / 4 > EVAL_MAX_INPUT_TOKENS) throw new EvalModelError('input_too_large');

    const call = new Tally();
    const book = (fn: (t: Tally) => void): void => {
      fn(call);
      fn(this.total);
    };
    const transport = new CountingTransport(this.opts.fetch, () => book((t) => (t.requests += 1)));
    const jsonSchema = toJsonSchema(req.schema, req.schemaName);
    const messages: ChatMessage[] = [...req.messages];
    const turnOf =
      this.opts.provider === 'anthropic'
        ? this.anthropicTurn(req, jsonSchema.schema, messages, transport, book)
        : this.openAiTurn(req, jsonSchema.schema, messages, transport, book);

    for (let ask = 1; ask <= MAX_REASKS + 1; ask++) {
      const turn = await turnOf();
      const parsed = parseWithRepair(req.schema, turn.raw);
      if (parsed.ok) {
        return {
          data: parsed.data,
          model: req.model,
          tokensIn: call.tokensIn,
          tokensOut: call.tokensOut,
          costUsd: call.unknown ? null : call.cost,
          raw: turn.raw,
          attempts: ask,
        };
      }
      // The ceiling counts every request of the answer, transport retries included: an invalid answer that
      // arrives as the last permitted request is not re-asked.
      if (transport.requests >= EVAL_MAX_HTTP_REQUESTS) break;
      turn.next(parsed.repromptMessage);
    }
    throw new EvalModelError('invalid_answer');
  }

  // ---- transport ----

  /**
   * One HTTP request with transport retries, all inside the 5 of the answer. Retried: no response,
   * 408, 409, 429 and 5xx. Anything else, or a broken body, is `provider_error`.
   */
  private async send<R>(
    transport: CountingTransport,
    book: (fn: (t: Tally) => void) => void,
    call: () => Promise<R>,
  ): Promise<R> {
    for (;;) {
      const { signal } = this.opts;
      if (signal.aborted) throw new EvalModelError('aborted');
      transport.beginAttempt();
      this.inFlight += 1;
      let failure: unknown;
      try {
        return await call();
      } catch (err) {
        failure = err;
      } finally {
        this.inFlight -= 1;
      }
      if (signal.aborted) {
        book((t) => (t.lost = true));
        throw new EvalModelError('aborted');
      }
      const status = statusOf(failure);
      if (status !== undefined) {
        // The provider answered with an error status: nothing was billed.
        if (!retryable(status)) throw new EvalModelError('provider_error');
      } else if (transport.failedWithoutResponse) {
        book((t) => (t.lost = true));
      } else {
        // Headers arrived but the body did not read, or the SDK failed before sending.
        if (transport.started) book((t) => (t.lost = true));
        throw new EvalModelError('provider_error');
      }
      if (transport.requests >= EVAL_MAX_HTTP_REQUESTS) throw new EvalModelError('provider_error');
      const pause = BACKOFF_MS[Math.min(transport.requests, BACKOFF_MS.length) - 1] ?? 5_000;
      if (!(await this.opts.timer.after(pause, signal))) throw new EvalModelError('aborted');
    }
  }

  /** Books one readable answer: usage-carrying answers add cost, others make it unknown. */
  private bookUsage(
    book: (fn: (t: Tally) => void) => void,
    model: string,
    usage: { tokensIn: number; tokensOut: number; cost?: number } | null,
  ): void {
    if (!usage) {
      book((t) => (t.lost = true));
      return;
    }
    const price = usage.cost ?? this.opts.estimateCost(model, usage.tokensIn, usage.tokensOut);
    book((t) => {
      t.tokensIn += usage.tokensIn;
      t.tokensOut += usage.tokensOut;
      t.usageSeen = true;
      if (price === null) t.lost = true;
      else t.cost += price;
    });
  }

  // ---- OpenAI and OpenRouter ----

  private openAiTurn(
    req: StructuredRequest<unknown>,
    schema: unknown,
    messages: ChatMessage[],
    transport: CountingTransport,
    book: (fn: (t: Tally) => void) => void,
  ): () => Promise<Turn> {
    const openrouter = this.opts.provider === 'openrouter';
    const client = new OpenAI({
      apiKey: this.opts.apiKey,
      ...(openrouter ? { baseURL: OPENROUTER_BASE_URL } : {}),
      maxRetries: 0,
      timeout: SDK_TIMEOUT_MS,
      fetch: transport.fetch,
    });
    const limit: Record<string, number> =
      !openrouter && isReasoningModel(req.model)
        ? { max_completion_tokens: EVAL_MAX_OUTPUT_TOKENS }
        : { temperature: 0, max_tokens: EVAL_MAX_OUTPUT_TOKENS };
    return async () => {
      const res = await this.send(transport, book, async () => {
        return client.chat.completions.create(
          {
            model: req.model,
            messages,
            ...limit,
            response_format: {
              type: 'json_schema',
              json_schema: { name: req.schemaName, schema: schema as Record<string, unknown>, strict: true },
            },
            // OpenRouter: real cost in `usage.cost`, and the session id of the review adapter.
            ...(openrouter && req.sessionId ? { session_id: req.sessionId } : {}),
            ...(openrouter ? { usage: { include: true } } : {}),
          },
          { signal: this.opts.signal },
        );
      });
      const apiCost = (res?.usage as { cost?: unknown } | null | undefined)?.cost;
      this.bookUsage(
        book,
        req.model,
        res?.usage
          ? {
              tokensIn: res.usage.prompt_tokens ?? 0,
              tokensOut: res.usage.completion_tokens ?? 0,
              ...(typeof apiCost === 'number' ? { cost: apiCost } : {}),
            }
          : null,
      );
      const choice = res?.choices?.[0];
      if (!choice) throw new EvalModelError('provider_error');
      const raw = choice.message?.content ?? '';
      return {
        raw,
        next: (reprompt) => {
          messages.push({ role: 'assistant', content: raw });
          messages.push({ role: 'user', content: reprompt });
        },
      };
    };
  }

  // ---- Anthropic ----

  private anthropicTurn(
    req: StructuredRequest<unknown>,
    schema: unknown,
    messages: ChatMessage[],
    transport: CountingTransport,
    book: (fn: (t: Tally) => void) => void,
  ): () => Promise<Turn> {
    const client = new Anthropic({
      apiKey: this.opts.apiKey,
      maxRetries: 0,
      timeout: SDK_TIMEOUT_MS,
      fetch: transport.fetch,
    });
    const toolName = req.schemaName.replace(/[^a-zA-Z0-9_-]/g, '_');
    const system = messages
      .filter((m) => m.role === 'system')
      .map((m) => m.content)
      .join('\n\n');
    const wire: Anthropic.MessageParam[] = messages
      .filter((m) => m.role !== 'system')
      .map((m) => ({ role: m.role as 'user' | 'assistant', content: m.content }));
    return async () => {
      const res = await this.send(transport, book, async () => {
        return client.messages.create(
          {
            model: req.model,
            system: system || undefined,
            messages: wire,
            max_tokens: EVAL_ANTHROPIC_MAX_OUTPUT_TOKENS,
            temperature: 0,
            tools: [
              {
                name: toolName,
                description: `Return the result as ${req.schemaName}.`,
                input_schema: schema as Anthropic.Tool.InputSchema,
              },
            ],
            tool_choice: { type: 'tool', name: toolName },
          },
          { signal: this.opts.signal },
        );
      });
      this.bookUsage(
        book,
        req.model,
        res?.usage
          ? { tokensIn: res.usage.input_tokens ?? 0, tokensOut: res.usage.output_tokens ?? 0 }
          : null,
      );
      const toolUse = Array.isArray(res?.content)
        ? res.content.find((b): b is Anthropic.ToolUseBlock => b.type === 'tool_use')
        : undefined;
      // A forced tool always answers with a tool_use; without one there is nothing to re-ask.
      if (!toolUse) throw new EvalModelError('provider_error');
      return {
        raw: JSON.stringify(toolUse.input),
        next: (reprompt) => {
          // The API rejects plain text after a tool_use: answer it with an error tool_result.
          wire.push({ role: 'assistant', content: res.content });
          wire.push({
            role: 'user',
            content: [{ type: 'tool_result', tool_use_id: toolUse.id, is_error: true, content: reprompt }],
          });
        },
      };
    };
  }
}
