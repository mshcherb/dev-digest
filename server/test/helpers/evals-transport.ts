/**
 * Model transport doubles of the evals suites. No real network and no real key: a recording,
 * abort-aware `fetch` that answers in the wire shape of OpenAI, OpenRouter or Anthropic.
 * It imports nothing from `src/app`, `src/composition` or `src/db` (the L06 guard checks that).
 */

export type WireProvider = 'openai' | 'anthropic' | 'openrouter';

/** Obviously fake keys; they only have to be non-empty. */
export const FAKE_KEYS: Record<WireProvider, string> = {
  openai: 'sk-fake-openai-not-a-key',
  anthropic: 'sk-ant-fake-not-a-key',
  openrouter: 'sk-or-fake-not-a-key',
};

/** Text a real provider might echo in an error body. It must never appear in an error or a log. */
export const PROVIDER_TEXT = 'PROVIDER_BODY_SENTINEL_77';

export interface Seen {
  url: string;
  headers: Record<string, string>;
  body: Record<string, any>;
}
export type Handler = (req: Seen, signal: AbortSignal | undefined) => Promise<Response> | Response;

export const json = (status: number, body: unknown): Response =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

export function abortError(): Error {
  return Object.assign(new Error('The operation was aborted'), { name: 'AbortError' });
}

/** Rejects like real `fetch` when the request's signal aborts. */
export function untilAbort<T>(signal: AbortSignal | undefined, work: Promise<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    if (signal?.aborted) return reject(abortError());
    signal?.addEventListener('abort', () => reject(abortError()), { once: true });
    work.then(resolve, reject);
  });
}

/** Never answers; rejects when the request is aborted. */
export const never: Handler = (_req, signal) => untilAbort(signal, new Promise<Response>(() => undefined));

/** A connection failure: no response at all. */
export const connectionError: Handler = () => {
  throw Object.assign(new TypeError('fetch failed'), { cause: { code: 'ECONNRESET' } });
};

/** Headers arrive at once, the body never finishes; it errors when the signal aborts. */
export const stalledBody: Handler = (_req, signal) => {
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      signal?.addEventListener('abort', () => controller.error(abortError()), { once: true });
    },
  });
  return new Response(stream, { status: 200, headers: { 'content-type': 'application/json' } });
};

/** Status 200, headers arrive, the body breaks at once. */
export const brokenBody: Handler = () => {
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(new TextEncoder().encode('{"choices":'));
      controller.error(new Error(`stream broke ${PROVIDER_TEXT}`));
    },
  });
  return new Response(stream, { status: 200, headers: { 'content-type': 'application/json' } });
};

/** An HTTP error status whose body holds provider text. */
export const status =
  (code: number): Handler =>
  () =>
    json(code, { error: { type: 'x', message: PROVIDER_TEXT } });

export const isAnthropic = (url: string): boolean => url.includes('anthropic.com');

export interface WireOptions {
  /** `usage.cost` of OpenAI-compatible answers (OpenRouter reports it). */
  cost?: number;
  /** Omit the `usage` object entirely. */
  noUsage?: boolean;
  tokensIn?: number;
  tokensOut?: number;
}

/** A successful answer in the wire shape of the provider the URL belongs to. */
export function successResponse(req: Seen, answer: unknown, opts: WireOptions = {}): Response {
  const tokensIn = opts.tokensIn ?? 1000;
  const tokensOut = opts.tokensOut ?? 200;
  if (isAnthropic(req.url)) {
    return json(200, {
      id: 'msg_1',
      type: 'message',
      role: 'assistant',
      model: 'claude-x',
      content: [{ type: 'tool_use', id: `toolu_${Math.random().toString(36).slice(2, 8)}`, name: req.body.tools?.[0]?.name ?? 't', input: answer }],
      stop_reason: 'tool_use',
      stop_sequence: null,
      ...(opts.noUsage ? {} : { usage: { input_tokens: tokensIn, output_tokens: tokensOut } }),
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
    ...(opts.noUsage
      ? {}
      : {
          usage: {
            prompt_tokens: tokensIn,
            completion_tokens: tokensOut,
            total_tokens: tokensIn + tokensOut,
            ...(opts.cost === undefined ? {} : { cost: opts.cost }),
          },
        }),
  });
}

export const ok =
  (answer: unknown, opts: WireOptions = {}): Handler =>
  (req) =>
    successResponse(req, answer, opts);

/** HTTP 200 with an empty `choices` list (OpenAI-compatible) or no content (Anthropic). */
export const noChoices: Handler = (req) =>
  isAnthropic(req.url)
    ? json(200, { id: 'm', type: 'message', role: 'assistant', model: 'x', content: [], stop_reason: 'end_turn', usage: { input_tokens: 5, output_tokens: 1 } })
    : json(200, { id: 'c', object: 'chat.completion', created: 1, model: 'm', choices: [], usage: { prompt_tokens: 5, completion_tokens: 1, total_tokens: 6 } });

/** The Anthropic API rejects a `tool_use` that the next user message does not answer with a `tool_result`. */
export function anthropicToolPairingError(body: Record<string, any>): string | null {
  const messages: { role: string; content: unknown }[] = body.messages ?? [];
  for (let i = 0; i < messages.length; i++) {
    const m = messages[i]!;
    if (m.role !== 'assistant' || !Array.isArray(m.content)) continue;
    const ids = (m.content as { type: string; id?: string }[]).filter((b) => b.type === 'tool_use').map((b) => b.id);
    if (ids.length === 0) continue;
    const next = messages[i + 1];
    const results = Array.isArray(next?.content)
      ? (next!.content as { type: string; tool_use_id?: string }[]).filter((b) => b.type === 'tool_result').map((b) => b.tool_use_id)
      : [];
    if (next?.role !== 'user' || ids.some((id) => !results.includes(id))) return 'tool_use without tool_result';
  }
  return null;
}

/**
 * The model transport double: records every request and answers with the handler of that index
 * (the last one repeats). The Anthropic side answers 400 when a `tool_use` is not followed by its
 * `tool_result`, as the real API does.
 */
export class Transport {
  readonly seen: Seen[] = [];
  private handlers: Handler[] = [];

  constructor(...handlers: Handler[]) {
    this.handlers = handlers;
  }

  set(...handlers: Handler[]): void {
    this.handlers = handlers;
  }

  readonly fetch: typeof fetch = async (input, init) => {
    const headers: Record<string, string> = {};
    new Headers(init?.headers).forEach((v, k) => {
      headers[k] = v;
    });
    const entry: Seen = {
      url: String(input instanceof Request ? input.url : input),
      headers,
      body: JSON.parse(String(init?.body ?? '{}')) as Record<string, any>,
    };
    this.seen.push(entry);
    if (isAnthropic(entry.url) && anthropicToolPairingError(entry.body)) {
      return json(400, { type: 'error', error: { type: 'invalid_request_error', message: 'tool_use ids were found without tool_result blocks' } });
    }
    const handler = this.handlers[Math.min(this.seen.length - 1, this.handlers.length - 1)]!;
    return handler(entry, init?.signal ?? undefined);
  };
}

/** A promise a test settles by hand: holds a request until `release` is called. */
export function gate(): { promise: Promise<void>; release: () => void } {
  let release!: () => void;
  const promise = new Promise<void>((resolve) => {
    release = resolve;
  });
  return { promise, release };
}

/** Answers with `handler` once the gate opens. */
export const held =
  (g: { promise: Promise<void> }, handler: Handler): Handler =>
  async (req, signal) => {
    await untilAbort(signal, g.promise);
    return handler(req, signal);
  };
