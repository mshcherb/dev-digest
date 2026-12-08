/**
 * The brief's model gateway over a recording, abort-aware `fetch` and a
 * ManualTimer: no live model, no real network, no real waiting.
 */
import { describe, it, expect, vi } from 'vitest';
import { MockSecretsProvider } from '../src/adapters/mocks.js';
import type { GenerateRequest, Provider } from '../src/modules/brief/application/ports.js';
import { SdkBriefModelGateway } from '../src/modules/brief/infrastructure/sdk-brief-model.gateway.js';
import { ManualTimer } from './helpers/manual-timer.js';

const ANSWER = {
  summary: 'Adds a thing.',
  risks: [
    { kind: 'k', title: 'Risk', explanation: 'e', severity: 'high', file_refs: ['src/a.ts:2'] },
  ],
  review_focus: [{ file: 'src/a.ts', line: 2, reason: 'new line' }],
};
const PROVIDER_TEXT = 'PROVIDER_BODY_SENTINEL_31';
const KEYS = { OPENAI_API_KEY: 'sk-test', ANTHROPIC_API_KEY: 'sk-ant-test', OPENROUTER_API_KEY: 'sk-or-test' };

interface Seen {
  url: string;
  body: Record<string, unknown>;
}
type Handler = (req: Seen, signal: AbortSignal | undefined) => Promise<Response> | Response;

const json = (status: number, body: unknown): Response =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

function abortError(): Error {
  return Object.assign(new Error('The operation was aborted'), { name: 'AbortError' });
}

/** Rejects like real `fetch` when the request's signal aborts. */
function untilAbort<T>(signal: AbortSignal | undefined, work: Promise<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    if (signal?.aborted) return reject(abortError());
    signal?.addEventListener('abort', () => reject(abortError()), { once: true });
    work.then(resolve, reject);
  });
}

const never = (signal: AbortSignal | undefined): Promise<Response> =>
  untilAbort(signal, new Promise<Response>(() => undefined));

/** Headers arrive, the body never finishes; it errors when the signal aborts. */
function stalledBody(signal: AbortSignal | undefined): Response {
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      signal?.addEventListener('abort', () => controller.error(abortError()), { once: true });
    },
  });
  return new Response(stream, { status: 200, headers: { 'content-type': 'application/json' } });
}

function brokenBody(): Response {
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(new TextEncoder().encode('{"choices":'));
      controller.error(new Error(`stream broke ${PROVIDER_TEXT}`));
    },
  });
  return new Response(stream, { status: 200, headers: { 'content-type': 'application/json' } });
}

function recorder(handlers: Handler[]) {
  const seen: Seen[] = [];
  const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
    const entry = { url: String(input instanceof Request ? input.url : input), body };
    seen.push(entry);
    const handler = handlers[Math.min(seen.length - 1, handlers.length - 1)]!;
    return handler(entry, init?.signal ?? undefined);
  }) as typeof fetch;
  return { fetchImpl, seen };
}

/** A successful provider answer in the provider's own wire shape. */
function success(provider: Provider, answer: unknown = ANSWER, extra: Record<string, unknown> = {}): Response {
  if (provider === 'anthropic') {
    return json(200, {
      id: 'msg_1',
      type: 'message',
      role: 'assistant',
      model: 'claude-x',
      content: [{ type: 'tool_use', id: 'tu_1', name: 'submit_brief', input: answer }],
      stop_reason: 'tool_use',
      stop_sequence: null,
      usage: { input_tokens: 1000, output_tokens: 200 },
    });
  }
  return json(200, {
    id: 'chatcmpl-1',
    object: 'chat.completion',
    created: 1,
    model: 'm',
    choices: [
      {
        index: 0,
        message: { role: 'assistant', content: typeof answer === 'string' ? answer : JSON.stringify(answer) },
        finish_reason: 'stop',
      },
    ],
    usage: { prompt_tokens: 1000, completion_tokens: 200, total_tokens: 1200, ...extra },
  });
}

function truncated(provider: Provider): Response {
  if (provider === 'anthropic') {
    return json(200, {
      id: 'msg_1',
      type: 'message',
      role: 'assistant',
      model: 'claude-x',
      content: [{ type: 'tool_use', id: 'tu_1', name: 'submit_brief', input: { summary: 'cut' } }],
      stop_reason: 'max_tokens',
      stop_sequence: null,
      usage: { input_tokens: 1000, output_tokens: 1500 },
    });
  }
  return json(200, {
    id: 'c',
    object: 'chat.completion',
    created: 1,
    model: 'm',
    choices: [{ index: 0, message: { role: 'assistant', content: '{"summary":"cut' }, finish_reason: 'length' }],
    usage: { prompt_tokens: 1000, completion_tokens: 1500, total_tokens: 2500 },
  });
}

const MODELS: Record<Provider, string> = {
  openai: 'gpt-4.1',
  anthropic: 'claude-x',
  openrouter: 'deepseek/deepseek-v4-flash',
};

const request = (provider: Provider, over: Partial<GenerateRequest> = {}): GenerateRequest => ({
  provider,
  model: MODELS[provider],
  system: 'system text',
  user: 'user text',
  maxTokens: 1500,
  deadlineMs: 90_000,
  ...over,
});

function gateway(handlers: Handler[], secrets: Record<string, string> = KEYS) {
  const { fetchImpl, seen } = recorder(handlers);
  const timer = new ManualTimer();
  const gw = new SdkBriefModelGateway({
    secrets: new MockSecretsProvider(secrets),
    fetch: fetchImpl,
    timer,
    estimateCost: () => 0.0123,
  });
  return { gw, seen, timer };
}

const refuse = (): never => {
  throw new TypeError('fetch failed');
};

describe.each(['openai', 'anthropic', 'openrouter'] as const)('brief model gateway (%s)', (provider) => {
  it('a plain success is one request, attempts 1, with tokens and cost', async () => {
    const { gw, seen } = gateway([() => success(provider)]);
    const out = await gw.generate(request(provider));
    expect(out).toMatchObject({ ok: true, tokensIn: 1000, tokensOut: 200, attempts: 1 });
    expect(out.ok && out.answer.reviewFocus[0]).toEqual({ file: 'src/a.ts', line: 2, reason: 'new line' });
    expect(out.ok && out.answer.risks[0]?.fileRefs).toEqual(['src/a.ts:2']);
    expect(seen).toHaveLength(1);
    expect(out.ok && out.costUsd).toBe(0.0123);
  });

  it('NFR-04: first request fails without an answer, second succeeds → 2 requests, attempts 2', async () => {
    const { gw, seen, timer } = gateway([refuse, () => success(provider)]);
    const pending = gw.generate(request(provider));
    await timer.waitForPending(2);
    await timer.advance(500);
    const out = await pending;
    expect(out).toMatchObject({ ok: true, attempts: 2 });
    expect(seen).toHaveLength(2);
  });

  it('NFR-04: every request fails → 3 requests, provider_error', async () => {
    const { gw, seen, timer } = gateway([refuse]);
    const pending = gw.generate(request(provider));
    await timer.waitForPending(2);
    await timer.advance(500);
    await timer.waitForPending(2);
    await timer.advance(1_500);
    const out = await pending;
    expect(out).toMatchObject({ ok: false, cause: 'provider_error', attempts: 3 });
    expect(seen).toHaveLength(3);
  });

  it('NFR-03: the request body carries the 1 500-token limit', async () => {
    const { gw, seen } = gateway([() => success(provider)]);
    await gw.generate(request(provider));
    const body = seen[0]!.body;
    expect(body.max_tokens).toBe(1500);
  });

  it('AC-35: the request carries the given model', async () => {
    const { gw, seen } = gateway([() => success(provider)]);
    await gw.generate(request(provider, { model: 'some/other-model' }));
    expect(seen[0]!.body.model).toBe('some/other-model');
  });

  it('AC-77: 404 unknown model → provider_error, 1 request, no provider text in the result', async () => {
    const { gw, seen } = gateway([() => json(404, { error: { message: PROVIDER_TEXT, type: 'not_found' } })]);
    const out = await gw.generate(request(provider));
    expect(out).toMatchObject({ ok: false, cause: 'provider_error', attempts: 1, detail: { status: 404 } });
    expect(seen).toHaveLength(1);
    expect(JSON.stringify(out)).not.toContain(PROVIDER_TEXT);
  });

  it('AC-78: a truncated answer (length / max_tokens) → invalid_answer, 1 request, tokens kept', async () => {
    const { gw, seen } = gateway([() => truncated(provider)]);
    const out = await gw.generate(request(provider));
    expect(out).toMatchObject({ ok: false, cause: 'invalid_answer', attempts: 1, tokensOut: 1500 });
    expect(out.ok === false && out.detail?.finishReason).toMatch(/length|max_tokens/);
    expect(seen).toHaveLength(1);
  });

  it('AC-78: an answer that does not match the schema → invalid_answer, 1 request', async () => {
    const { gw, seen } = gateway([() => success(provider, { summary: 'only a summary' })]);
    const out = await gw.generate(request(provider));
    expect(out).toMatchObject({ ok: false, cause: 'invalid_answer', attempts: 1 });
    expect(seen).toHaveLength(1);
  });

  it('AC-77: headers then a body stream error → provider_error, 1 request, message without provider text', async () => {
    const { gw, seen } = gateway([() => brokenBody()]);
    const out = await gw.generate(request(provider));
    expect(out).toMatchObject({ ok: false, cause: 'provider_error', attempts: 1 });
    expect(seen).toHaveLength(1);
    expect(JSON.stringify(out)).not.toContain(PROVIDER_TEXT);
  });

  it('AC-77: a 200 answer without choices or tool block → provider_error', async () => {
    const { gw } = gateway([() => json(200, provider === 'anthropic' ? { id: 'm', type: 'message', role: 'assistant', model: 'm', content: [], stop_reason: 'end_turn', usage: { input_tokens: 1, output_tokens: 1 } } : { id: 'c', object: 'chat.completion', created: 1, model: 'm', choices: [] })]);
    const out = await gw.generate(request(provider));
    expect(out).toMatchObject({ ok: false, cause: 'provider_error', attempts: 1 });
  });

  it('NFR-08: no answer → timeout at 90 s, requests counted', async () => {
    const { gw, seen, timer } = gateway([(_r, signal) => never(signal)]);
    const pending = gw.generate(request(provider));
    await timer.waitForPending(1);
    await timer.advance(89_999);
    expect(seen).toHaveLength(1);
    await timer.advance(1);
    const out = await pending;
    expect(out).toMatchObject({ ok: false, cause: 'timeout', attempts: 1 });
    expect(timer.registered[0]).toBe(90_000);
  });

  it('NFR-08: headers then a stalled body → timeout at 90 s', async () => {
    const { gw, seen, timer } = gateway([(_r, signal) => stalledBody(signal)]);
    const pending = gw.generate(request(provider));
    await timer.waitForPending(1);
    await vi.waitFor(() => expect(seen).toHaveLength(1));
    await timer.advance(90_000);
    expect(await pending).toMatchObject({ ok: false, cause: 'timeout', attempts: 1 });
  });

  it('AC-88: an answer after the deadline is ignored', async () => {
    let answerLate!: () => void;
    const late = new Promise<void>((r) => (answerLate = r));
    // This transport ignores the abort on purpose and answers after the deadline.
    const { gw, seen, timer } = gateway([async () => (await late, success(provider))]);
    const pending = gw.generate(request(provider));
    await timer.waitForPending(1);
    await vi.waitFor(() => expect(seen).toHaveLength(1));
    await timer.advance(90_000);
    const out = await pending;
    expect(out).toMatchObject({ ok: false, cause: 'timeout' });
    answerLate();
    await timer.advance(0);
    expect(out).toMatchObject({ ok: false, cause: 'timeout' });
  });

  it('NFR-08: the deadline covers the retries (timeout during the backoff)', async () => {
    const { gw, seen, timer } = gateway([refuse]);
    const pending = gw.generate(request(provider, { deadlineMs: 300 }));
    await timer.waitForPending(2);
    await timer.advance(300);
    expect(await pending).toMatchObject({ ok: false, cause: 'timeout', attempts: 1 });
    expect(seen).toHaveLength(1);
  });

  it('AC-75: a missing key → config_error naming the provider, 0 requests', async () => {
    const { gw, seen } = gateway([() => success(provider)], {});
    await expect(gw.ensureConfigured(provider)).rejects.toMatchObject({
      code: 'config_error',
      details: { provider },
    });
    await expect(gw.generate(request(provider))).rejects.toMatchObject({ code: 'config_error' });
    expect(seen).toHaveLength(0);
  });
});

describe('brief model gateway: wire details', () => {
  it('AC-26: a fenced JSON answer is repaired locally → success, 1 request', async () => {
    for (const provider of ['openai', 'openrouter'] as const) {
      const fenced = '```json\n' + JSON.stringify(ANSWER) + '\n```';
      const { gw, seen } = gateway([() => success(provider, fenced)]);
      const out = await gw.generate(request(provider));
      expect(out).toMatchObject({ ok: true, attempts: 1 });
      expect(seen).toHaveLength(1);
    }
  });

  it('AC-78: invalid JSON text → invalid_answer, 1 request', async () => {
    const { gw, seen } = gateway([() => success('openai', 'sorry, no JSON here')]);
    expect(await gw.generate(request('openai'))).toMatchObject({ ok: false, cause: 'invalid_answer' });
    expect(seen).toHaveLength(1);
  });

  it('NFR-03: the OpenRouter request carries provider.require_parameters true, usage accounting and the OpenRouter URL', async () => {
    const { gw, seen } = gateway([() => success('openrouter')]);
    await gw.generate(request('openrouter'));
    expect(seen[0]!.url).toContain('openrouter.ai/api/v1/chat/completions');
    expect(seen[0]!.body.provider).toEqual({ require_parameters: true });
    expect(seen[0]!.body.usage).toEqual({ include: true });
    expect((seen[0]!.body.response_format as { type: string }).type).toBe('json_schema');
  });

  it('AC-89: deepseek-v4 on OpenRouter carries reasoning effort none; other models carry no reasoning field', async () => {
    const flash = gateway([() => success('openrouter')]);
    await flash.gw.generate(request('openrouter', { model: 'deepseek/deepseek-v4-flash' }));
    expect(flash.seen[0]!.body.reasoning).toEqual({ effort: 'none' });
    expect(flash.seen[0]!.body.max_tokens).toBe(1500);
    expect(flash.seen[0]!.body.provider).toEqual({ require_parameters: true });
    const mini = gateway([() => success('openrouter')]);
    await mini.gw.generate(request('openrouter', { model: 'openai/gpt-4.1-mini' }));
    expect(mini.seen[0]!.body).not.toHaveProperty('reasoning');
    const direct = gateway([() => success('openai')]);
    await direct.gw.generate(request('openai', { model: 'deepseek/deepseek-v4-flash' }));
    expect(direct.seen[0]!.body).not.toHaveProperty('reasoning');
  });

  it('NFR-03: a reasoning model gets max_completion_tokens; openai has no OpenRouter fields', async () => {
    const reasoning = gateway([() => success('openai')]);
    await reasoning.gw.generate(request('openai', { model: 'gpt-5-mini' }));
    expect(reasoning.seen[0]!.body.max_completion_tokens).toBe(1500);
    expect(reasoning.seen[0]!.body.max_tokens).toBeUndefined();
    const plain = gateway([() => success('openai')]);
    await plain.gw.generate(request('openai'));
    expect(plain.seen[0]!.body.provider).toBeUndefined();
    expect(plain.seen[0]!.url).toContain('api.openai.com');
  });

  it('NFR-03: anthropic forces the single tool', async () => {
    const { gw, seen } = gateway([() => success('anthropic')]);
    await gw.generate(request('anthropic'));
    expect(seen[0]!.body.tool_choice).toEqual({ type: 'tool', name: 'submit_brief' });
    expect(seen[0]!.url).toContain('api.anthropic.com');
  });

  it('OpenRouter usage.cost wins over the price book', async () => {
    const { gw } = gateway([() => success('openrouter', ANSWER, { cost: 0.0042 })]);
    const out = await gw.generate(request('openrouter'));
    expect(out.ok && out.costUsd).toBe(0.0042);
  });

  it('NFR-01: a failure that never reached HTTP does not retry for an HTTP error answer (429 is one request)', async () => {
    const { gw, seen } = gateway([() => json(429, { error: { message: PROVIDER_TEXT } })]);
    const out = await gw.generate(request('openai'));
    expect(out).toMatchObject({ ok: false, cause: 'provider_error', attempts: 1 });
    expect(seen).toHaveLength(1);
  });
});
