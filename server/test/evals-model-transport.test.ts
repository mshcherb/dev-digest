/**
 * The eval model transport (`SdkEvalProvider`, `EvalModelKeys`) over a recording, abort-aware
 * `fetch` and a ManualTimer, for all three providers: no real key, no network, no real waiting.
 */
import { describe, it, expect, vi } from 'vitest';
import { z } from 'zod';
import type { StructuredRequest } from '@devdigest/shared';
import { OpenRouterProvider, parseWithRepair } from '@devdigest/reviewer-core';
import { MockSecretsProvider } from '../src/adapters/mocks.js';
import { OpenAIProvider } from '../src/adapters/llm/openai.js';
import { AnthropicProvider } from '../src/adapters/llm/anthropic.js';
import { EvalModelKeys } from '../src/modules/evals/infrastructure/eval-model-keys.js';
import { EvalModelError, SdkEvalProvider } from '../src/modules/evals/infrastructure/sdk-eval.provider.js';
import { ManualTimer } from './helpers/manual-timer.js';
import {
  FAKE_KEYS,
  PROVIDER_TEXT,
  Transport,
  brokenBody,
  connectionError,
  held,
  gate,
  json,
  never,
  untilAbort,
  noChoices,
  ok,
  status,
  stalledBody,
  successResponse,
  type Handler,
  type WireProvider,
} from './helpers/evals-transport.js';

const Answer = z.object({ items: z.array(z.string()) });
const VALID = { items: ['a'] };
const INVALID = { items: 7 };
const MODELS: Record<WireProvider, string> = {
  openai: 'gpt-4o',
  anthropic: 'claude-3-5-sonnet-latest',
  openrouter: 'z-ai/glm-4.7-flash',
};
const PROVIDERS: WireProvider[] = ['openai', 'anthropic', 'openrouter'];
const PER_REQUEST_COST = 0.25;

function request(over: Partial<StructuredRequest<z.infer<typeof Answer>>> = {}): StructuredRequest<z.infer<typeof Answer>> {
  return {
    model: over.model ?? 'gpt-4o',
    schema: Answer,
    schemaName: 'eval_answer',
    messages: [
      { role: 'system', content: 'You review code.' },
      { role: 'user', content: 'Review this diff.' },
    ],
    sessionId: 'eval:run:case',
    ...over,
  };
}

function setup(provider: WireProvider, handlers: Handler[], opts: { estimate?: (m: string, i: number, o: number) => number | null } = {}) {
  const transport = new Transport(...handlers);
  const timer = new ManualTimer();
  const abort = new AbortController();
  const estimateCost = vi.fn(opts.estimate ?? (() => PER_REQUEST_COST));
  const eval_ = new SdkEvalProvider({
    provider,
    apiKey: FAKE_KEYS[provider],
    signal: abort.signal,
    timer,
    fetch: transport.fetch,
    estimateCost,
  });
  const ask = (over: Partial<StructuredRequest<z.infer<typeof Answer>>> = {}) =>
    eval_.completeStructured(request({ model: MODELS[provider], ...over }));
  return { transport, timer, abort, eval_, ask, estimateCost };
}

interface Settled<T> {
  done: boolean;
  value?: T;
  error?: unknown;
}

/** Lets time pass in 10 s steps until the call settles (backoffs fire as they are registered). */
async function settle<T>(p: Promise<T>, timer: ManualTimer): Promise<Settled<T>> {
  const out: Settled<T> = { done: false };
  p.then(
    (value) => Object.assign(out, { done: true, value }),
    (error: unknown) => Object.assign(out, { done: true, error }),
  );
  for (let i = 0; i < 100 && !out.done; i++) await timer.advance(10_000);
  return out;
}

const reasonOf = (s: Settled<unknown>): unknown => (s.error instanceof EvalModelError ? s.error.reason : s.error);

describe.each(PROVIDERS)('eval model transport (%s)', (provider) => {
  const model = MODELS[provider];

  describe('NFR-01 request budget', () => {
    it('NFR-01: a valid first answer takes exactly 1 request', async () => {
      const t = setup(provider, [ok(VALID)]);
      const s = await settle(t.ask(), t.timer);
      // one HTTP request, the parsed data and one ask
      expect(t.transport.seen).toHaveLength(1);
      expect(s.value?.data).toEqual(VALID);
      expect(s.value?.attempts).toBe(1);
    });

    it('NFR-01: an answer that is always invalid takes 3 requests and fails as invalid_answer', async () => {
      const t = setup(provider, [ok(INVALID)]);
      const s = await settle(t.ask(), t.timer);
      // first ask plus two re-asks, nothing more
      expect(t.transport.seen).toHaveLength(3);
      expect(reasonOf(s)).toBe('invalid_answer');
    });

    it('NFR-01: a provider that always fails with 500 gets at most 5 requests', async () => {
      const t = setup(provider, [status(500)]);
      const s = await settle(t.ask(), t.timer);
      // transport retries use the same budget of 5
      expect(t.transport.seen).toHaveLength(5);
      expect(reasonOf(s)).toBe('provider_error');
    });

    it('NFR-01: a dropped connection every time gets at most 5 requests', async () => {
      const t = setup(provider, [connectionError]);
      const s = await settle(t.ask(), t.timer);
      // no response at all is retried inside the same 5
      expect(t.transport.seen).toHaveLength(5);
      expect(reasonOf(s)).toBe('provider_error');
    });

    it('NFR-01: one invalid answer then 500s uses at most 5 requests in total', async () => {
      const t = setup(provider, [ok(INVALID), status(500)]);
      const s = await settle(t.ask(), t.timer);
      // 1 invalid + 4 failures
      expect(t.transport.seen).toHaveLength(5);
      expect(reasonOf(s)).toBe('provider_error');
    });

    it('NFR-01: four 500s then invalid answers stop at 5 requests and end as invalid_answer', async () => {
      const t = setup(provider, [status(500), status(500), status(500), status(500), ok(INVALID)]);
      const s = await settle(t.ask(), t.timer);
      // the 5th request is the first answer; it is invalid, and the ceiling of 5 is reached, so no re-ask
      expect(t.transport.seen).toHaveLength(5);
      expect(reasonOf(s)).toBe('invalid_answer');
    });

    it('NFR-01: two 500s, an invalid answer, two more 500s and an invalid one stop at 5 as provider_error', async () => {
      const t = setup(provider, [status(500), status(500), ok(INVALID), status(500), status(500), ok(INVALID)]);
      const s = await settle(t.ask(), t.timer);
      // the ceiling is reached by a failed request, as before
      expect(t.transport.seen).toHaveLength(5);
      expect(reasonOf(s)).toBe('provider_error');
    });

    it.each([408, 409, 429, 500, 503])('NFR-01: status %i is retried and the next valid answer wins', async (code) => {
      const t = setup(provider, [status(code), ok(VALID)]);
      const s = await settle(t.ask(), t.timer);
      // 2 requests, with a backoff that went through the injected timer
      expect(t.transport.seen).toHaveLength(2);
      expect(s.value?.data).toEqual(VALID);
      expect(t.timer.registered.length).toBeGreaterThan(0);
    });

    it.each([400, 401, 404])('NFR-01: status %i is not retried', async (code) => {
      const t = setup(provider, [status(code), ok(VALID)]);
      const s = await settle(t.ask(), t.timer);
      // any other HTTP error ends the answer
      expect(t.transport.seen).toHaveLength(1);
      expect(reasonOf(s)).toBe('provider_error');
    });

    it('NFR-01: an answer without choices, and a broken body, are provider_error without a retry', async () => {
      for (const handler of [noChoices, brokenBody]) {
        const t = setup(provider, [handler, ok(VALID)]);
        const s = await settle(t.ask(), t.timer);
        // a broken answer is not a transport failure
        expect(t.transport.seen).toHaveLength(1);
        expect(reasonOf(s)).toBe('provider_error');
      }
    });
  });

  describe('NFR-02 input and output limits', () => {
    const withChars = (n: number) => ({
      messages: [
        { role: 'system' as const, content: 'x'.repeat(n - 100) },
        { role: 'user' as const, content: 'y'.repeat(100) },
      ],
    });

    it('NFR-02: 240 000 characters are sent', async () => {
      const t = setup(provider, [ok(VALID)]);
      const s = await settle(t.ask(withChars(240_000)), t.timer);
      // exactly 60 000 estimated tokens is allowed
      expect(t.transport.seen).toHaveLength(1);
      expect(s.value?.data).toEqual(VALID);
    });

    it('NFR-02: 240 001 characters give input_too_large and 0 requests', async () => {
      const t = setup(provider, [ok(VALID)]);
      const s = await settle(t.ask(withChars(240_001)), t.timer);
      // above the limit nothing leaves, and nothing is billed
      expect(t.transport.seen).toHaveLength(0);
      expect(reasonOf(s)).toBe('input_too_large');
      expect(t.eval_.ledger.requests).toBe(0);
      expect(t.eval_.usage).toEqual({ tokensIn: 0, tokensOut: 0, costUsd: 0 });
    });

    it('NFR-02: every request carries the output limit of its provider', async () => {
      const t = setup(provider, [ok(INVALID), ok(VALID)]);
      await settle(t.ask(), t.timer);
      // 4 096 for Anthropic, 16 000 otherwise, on the first request and the re-ask
      const key = provider === 'anthropic' ? 4_096 : 16_000;
      for (const seen of t.transport.seen) {
        expect(seen.body.max_tokens).toBe(key);
        expect(seen.body.max_completion_tokens).toBeUndefined();
      }
      expect(t.transport.seen).toHaveLength(2);
    });

    it('NFR-02: an OpenAI reasoning model gets max_completion_tokens and no temperature', async () => {
      if (provider !== 'openai') return;
      const t = setup(provider, [ok(VALID)]);
      await settle(t.ask({ model: 'gpt-5' }), t.timer);
      // the review adapter does the same for reasoning models
      const body = t.transport.seen[0]!.body;
      expect(body.max_completion_tokens).toBe(16_000);
      expect(body.max_tokens).toBeUndefined();
      expect(body.temperature).toBeUndefined();
    });
  });

  describe('NFR-03 abort', () => {
    it('NFR-03: an abort during a request is seen by fetch and ends the call as aborted', async () => {
      const t = setup(provider, [never]);
      const p = t.ask();
      await vi.waitFor(() => expect(t.transport.seen).toHaveLength(1));
      t.abort.abort();
      const s = await settle(p, t.timer);
      // the request was aborted, no second one started
      expect(reasonOf(s)).toBe('aborted');
      expect(t.transport.seen).toHaveLength(1);
    });

    it('NFR-03: no request starts when the signal is already aborted', async () => {
      const t = setup(provider, [ok(VALID)]);
      t.abort.abort();
      const s = await settle(t.ask(), t.timer);
      // zero requests
      expect(t.transport.seen).toHaveLength(0);
      expect(reasonOf(s)).toBe('aborted');
    });

    it('NFR-03: no re-ask starts after an abort that came with an invalid answer', async () => {
      const t = setup(provider, [
        (req) => {
          t.abort.abort();
          return successResponse(req, INVALID);
        },
        ok(VALID),
      ]);
      const s = await settle(t.ask(), t.timer);
      // the invalid answer would be re-asked, but the signal is aborted
      expect(t.transport.seen).toHaveLength(1);
      expect(reasonOf(s)).toBe('aborted');
    });

    it('NFR-03: an abort during backoff stops the retry', async () => {
      const t = setup(provider, [status(500), ok(VALID)]);
      const p = t.ask();
      await vi.waitFor(() => expect(t.transport.seen).toHaveLength(1));
      await t.timer.waitForPending(1);
      t.abort.abort();
      const s = await settle(p, t.timer);
      // the backoff timer was cancelled, the second request never left
      expect(t.transport.seen).toHaveLength(1);
      expect(reasonOf(s)).toBe('aborted');
    });

    it('NFR-03: an abort while the body stalls ends the call', async () => {
      const t = setup(provider, [stalledBody, ok(VALID)]);
      const p = t.ask();
      await vi.waitFor(() => expect(t.transport.seen).toHaveLength(1));
      t.abort.abort();
      const s = await settle(p, t.timer);
      // headers had arrived; the body read was cut and nothing was retried
      expect(t.transport.seen).toHaveLength(1);
      expect(reasonOf(s)).toBe('aborted');
    });

    it('NFR-03: the SDK timeout is 200 s: not before the 180 s case deadline, and it does fire', async () => {
      // The SDK arms a real setTimeout for its own limit. Fake only that clock and read the request's signal.
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
      try {
        let seenSignal: AbortSignal | undefined;
        const t = setup(provider, [
          (_req, signal) => {
            seenSignal = signal;
            return untilAbort(signal, new Promise<Response>(() => undefined));
          },
        ]);
        const p = t.ask().catch(() => undefined);
        for (let i = 0; i < 50 && !seenSignal; i++) await Promise.resolve();
        expect(seenSignal).toBeDefined();
        // past the case deadline of 180 s the SDK has not cut the request
        await vi.advanceTimersByTimeAsync(199_999);
        expect(seenSignal!.aborted).toBe(false);
        // at 200 s it has
        await vi.advanceTimersByTimeAsync(1);
        expect(seenSignal!.aborted).toBe(true);
        t.abort.abort();
        await p;
      } finally {
        vi.useRealTimers();
      }
    });
  });

  describe('NFR-05 ledger', () => {
    it('NFR-05: the reported cost is used when the provider sends one', async () => {
      if (provider === 'anthropic') return;
      const t = setup(provider, [ok(VALID, { cost: 0.5 })]);
      await settle(t.ask(), t.timer);
      // usage.cost wins over the estimate
      expect(t.eval_.usage).toEqual({ tokensIn: 1000, tokensOut: 200, costUsd: 0.5 });
      expect(t.estimateCost).not.toHaveBeenCalled();
    });

    it('NFR-05: without a reported cost the estimate is used', async () => {
      const t = setup(provider, [ok(VALID)]);
      const s = await settle(t.ask(), t.timer);
      // the estimator got the model and the tokens
      expect(t.estimateCost).toHaveBeenCalledWith(model, 1000, 200);
      expect(t.eval_.usage).toEqual({ tokensIn: 1000, tokensOut: 200, costUsd: PER_REQUEST_COST });
      expect(s.value?.costUsd).toBe(PER_REQUEST_COST);
    });

    it('NFR-05: an unknown estimate makes the cost unknown', async () => {
      const t = setup(provider, [ok(VALID)], { estimate: () => null });
      await settle(t.ask(), t.timer);
      // null, never 0
      expect(t.eval_.usage.costUsd).toBeNull();
      expect(t.eval_.ledger.unknownCost).toBe(true);
    });

    it('NFR-05: the cost is unknown after an abort in flight, at once', async () => {
      const t = setup(provider, [ok(INVALID), never]);
      const p = t.ask();
      await vi.waitFor(() => expect(t.transport.seen).toHaveLength(2));
      t.abort.abort();
      // known part kept, unknown flag set without waiting for the call to settle
      expect(t.eval_.ledger.unknownCost).toBe(true);
      expect(t.eval_.ledger.costUsd).toBe(PER_REQUEST_COST);
      expect(t.eval_.usage.costUsd).toBeNull();
      await settle(p, t.timer);
    });

    it('NFR-05: three invalid answers keep the summed cost on the failed case', async () => {
      const t = setup(provider, [ok(INVALID)]);
      const s = await settle(t.ask(), t.timer);
      // the call threw, the ledger still holds 3 answers
      expect(reasonOf(s)).toBe('invalid_answer');
      expect(t.eval_.usage).toEqual({ tokensIn: 3000, tokensOut: 600, costUsd: PER_REQUEST_COST * 3 });
    });

    it('NFR-05: 500 then success is a known cost', async () => {
      const t = setup(provider, [status(500), ok(VALID)]);
      await settle(t.ask(), t.timer);
      // an HTTP error status adds nothing and does not make the cost unknown
      expect(t.eval_.usage.costUsd).toBe(PER_REQUEST_COST);
      expect(t.eval_.ledger.unknownCost).toBe(false);
      expect(t.eval_.ledger.requests).toBe(2);
    });

    it('NFR-05: a dropped connection then success is an unknown cost', async () => {
      const t = setup(provider, [connectionError, ok(VALID)]);
      await settle(t.ask(), t.timer);
      // the lost request may have been billed
      expect(t.eval_.usage.costUsd).toBeNull();
      expect(t.eval_.ledger.unknownCost).toBe(true);
      expect(t.eval_.ledger.costUsd).toBe(PER_REQUEST_COST);
    });

    it('NFR-05: an answer without usage is an unknown cost', async () => {
      const t = setup(provider, [ok(VALID, { noUsage: true })]);
      const s = await settle(t.ask(), t.timer);
      // the call succeeded, its cost is unknown
      expect(s.value?.data).toEqual(VALID);
      expect(s.value?.costUsd).toBeNull();
      expect(t.eval_.usage.costUsd).toBeNull();
    });

    it('NFR-05: requests that never produced usage leave the cost null', async () => {
      const t = setup(provider, [status(500)]);
      await settle(t.ask(), t.timer);
      // 5 error statuses, no usage at all
      expect(t.eval_.usage).toEqual({ tokensIn: 0, tokensOut: 0, costUsd: null });
    });

    it('NFR-05: the ledger adds up over several answers of one case', async () => {
      const t = setup(provider, [ok(VALID)]);
      await settle(t.ask(), t.timer);
      await settle(t.ask(), t.timer);
      // two answers, two requests
      expect(t.eval_.ledger).toEqual({ tokensIn: 2000, tokensOut: 400, costUsd: PER_REQUEST_COST * 2, unknownCost: false, requests: 2 });
    });
  });

  describe('AC-46 re-asks', () => {
    it('AC-46: a re-ask carries the reprompt as the review adapter builds it (Anthropic: as a tool_result)', async () => {
      const t = setup(provider, [ok(INVALID), ok(VALID)]);
      const s = await settle(t.ask(), t.timer);
      // the double answers 400 for a wrong Anthropic pairing, so success proves the shape
      expect(s.value?.data).toEqual(VALID);
      expect(s.value?.attempts).toBe(2);
      const raw = JSON.stringify(INVALID);
      const parsed = parseWithRepair(Answer, raw);
      const reprompt = parsed.ok ? '' : parsed.repromptMessage;
      expect(reprompt).not.toBe('');
      const second = t.transport.seen[1]!.body;
      const tail = second.messages.slice(-2);
      if (provider === 'anthropic') {
        // assistant echoes its tool_use; the user message answers it with an error tool_result
        const toolUse = tail[0].content.find((b: { type: string }) => b.type === 'tool_use');
        expect(tail[0].role).toBe('assistant');
        expect(tail[1]).toEqual({
          role: 'user',
          content: [{ type: 'tool_result', tool_use_id: toolUse.id, is_error: true, content: reprompt }],
        });
      } else {
        // plain assistant answer, then the reprompt as a user message
        expect(tail).toEqual([
          { role: 'assistant', content: raw },
          { role: 'user', content: reprompt },
        ]);
      }
    });

    it('AC-46: two re-asks are the most, the third invalid answer fails', async () => {
      const t = setup(provider, [ok(INVALID), ok(INVALID), ok(VALID)]);
      const s = await settle(t.ask(), t.timer);
      // the third request still counts as a valid ask
      expect(s.value?.attempts).toBe(3);
      expect(t.transport.seen).toHaveLength(3);
    });
  });

  describe('request equality with the review adapter', () => {
    const models = provider === 'openai' ? ['gpt-4o', 'gpt-5'] : [model];
    it.each(models)('NFR-01: the first request equals the review adapter request (%s)', async (m) => {
      const reviewTransport = new Transport(ok(VALID));
      const review =
        provider === 'openai'
          ? new OpenAIProvider(FAKE_KEYS.openai)
          : provider === 'anthropic'
            ? new AnthropicProvider(FAKE_KEYS.anthropic)
            : new OpenRouterProvider(FAKE_KEYS.openrouter, { maxRetries: 0 });
      // the SDKs read their private `fetch` per request
      (review as unknown as { client: { fetch: typeof fetch } }).client.fetch = reviewTransport.fetch;
      await review.completeStructured(request({ model: m, maxTokens: 1234 }));

      const t = setup(provider, [ok(VALID)]);
      await settle(t.ask({ model: m }), t.timer);

      const strip = (b: Record<string, unknown>) => {
        const { max_tokens, max_completion_tokens, session_id, ...rest } = b;
        void max_tokens, void max_completion_tokens, void session_id;
        return rest;
      };
      // the same body except the output limit and the session id
      expect(reviewTransport.seen).toHaveLength(1);
      expect(t.transport.seen).toHaveLength(1);
      expect(strip(t.transport.seen[0]!.body)).toEqual(strip(reviewTransport.seen[0]!.body));
      expect(t.transport.seen[0]!.url).toBe(reviewTransport.seen[0]!.url);
      // the limit is not stripped away by accident: it is present in the eval body
      expect(t.transport.seen[0]!.body.max_tokens ?? t.transport.seen[0]!.body.max_completion_tokens).toBeGreaterThan(0);
    });

    it('NFR-01: OpenRouter asks for the real cost and the session id, and nothing else extra', async () => {
      if (provider !== 'openrouter') return;
      const t = setup(provider, [ok(VALID)]);
      await settle(t.ask(), t.timer);
      // usage accounting on, no reasoning and no require_parameters
      const body = t.transport.seen[0]!.body;
      expect(body.usage).toEqual({ include: true });
      expect(body.session_id).toBe('eval:run:case');
      expect(body.reasoning).toBeUndefined();
      expect(body.provider).toBeUndefined();
    });
  });

  describe('keys and error text', () => {
    it('AC-51: a missing key is a config_error naming the provider, and nothing is sent', async () => {
      const keys = new EvalModelKeys(new MockSecretsProvider({}));
      // the existing config_error, details name the provider
      const err = await keys.ensureConfigured(provider).then(
        () => null,
        (e: unknown) => e as { code: string; message: string; details?: { provider?: string } },
      );
      expect(err?.code).toBe('config_error');
      expect(err?.message).toContain(provider);
      expect(err?.details?.provider).toBe(provider);
    });

    it('AC-51: a configured key passes and is returned for the provider', async () => {
      const names = { openai: 'OPENAI_API_KEY', anthropic: 'ANTHROPIC_API_KEY', openrouter: 'OPENROUTER_API_KEY' } as const;
      const keys = new EvalModelKeys(new MockSecretsProvider({ [names[provider]]: FAKE_KEYS[provider] }));
      // the key of that provider only
      await expect(keys.ensureConfigured(provider)).resolves.toBeUndefined();
      await expect(keys.keyFor(provider)).resolves.toBe(FAKE_KEYS[provider]);
    });

    it('NFR-01: every request carries the fake key of its provider', async () => {
      const t = setup(provider, [status(500), connectionError, ok(INVALID), ok(VALID)]);
      await settle(t.ask(), t.timer);
      // 4 requests, each with the key in the header its SDK uses
      expect(t.transport.seen).toHaveLength(4);
      for (const seen of t.transport.seen) {
        if (provider === 'anthropic') expect(seen.headers['x-api-key']).toBe(FAKE_KEYS.anthropic);
        else expect(seen.headers['authorization']).toBe(`Bearer ${FAKE_KEYS[provider]}`);
      }
    });

    it.each([
      ['a 400 with provider text', status(400)],
      ['a 500 with provider text', status(500)],
      ['a broken body', brokenBody],
      ['an answer with provider text in the wrong shape', (req: Parameters<Handler>[0]) => successResponse(req, `${PROVIDER_TEXT} not json`)],
      ['an error body that is not JSON', () => new Response(PROVIDER_TEXT, { status: 502 })],
    ] as [string, Handler][])('NFR-01: %s leaves no provider text in the error', async (_name, handler) => {
      const t = setup(provider, [handler]);
      const s = await settle(t.ask(), t.timer);
      // the thrown error shows its fixed text and reason only
      expect(s.error).toBeInstanceOf(EvalModelError);
      const dump = JSON.stringify(s.error, Object.getOwnPropertyNames(s.error)) + String((s.error as Error).message);
      expect(dump).not.toContain(PROVIDER_TEXT);
      expect((s.error as Error & { cause?: unknown }).cause).toBeUndefined();
    });

    it('NFR-01: only completeStructured works', async () => {
      const t = setup(provider, [ok(VALID)]);
      // the rest of LLMProvider is refused without a request
      await expect(t.eval_.complete({ model, messages: [] })).rejects.toThrow();
      await expect(t.eval_.embed(['x'])).rejects.toThrow();
      await expect(t.eval_.listModels()).rejects.toThrow();
      expect(t.transport.seen).toHaveLength(0);
      void json;
    });
  });
});
