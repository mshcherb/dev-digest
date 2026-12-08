/**
 * The brief's model transport through the real routes over a real Postgres (Testcontainers):
 * provider and model from the Risk Brief setting, request counts and retry rule, the 90 s limit,
 * answers that must not be stored. The transport is a recording, abort-aware double and a
 * ManualTimer: no live model, no real network, no real waiting. Every secret is fake, and the
 * three `overrides.llm` doubles throw on any call.
 * (Docker only; the dev database is never touched: the app gets the container's db.)
 */
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import { PrBriefResponse } from '@devdigest/shared';
import { startPg, dockerAvailable, type PgFixture } from './helpers/pg.js';
import {
  GOOD_ANSWER,
  addPr,
  addRepo,
  buildBriefApp,
  clearFeatureModels,
  connectionError,
  gate,
  invalidAnswer,
  json,
  never,
  ok,
  stalledBody,
  storedBriefJson,
  successResponse,
  truncatedAnswer,
  type BriefHarness,
  type ProviderId,
} from './helpers/brief-harness.js';
import { seed } from '../src/db/seed.js';
import * as t from '../src/db/schema.js';

const hasDocker = await dockerAvailable();
const d = hasDocker ? describe : describe.skip;

if (!hasDocker) {
  // eslint-disable-next-line no-console
  console.warn('[brief-transport] Docker not available: skipping integration tests.');
}

const PROVIDERS: { id: ProviderId; model: string; host: string }[] = [
  { id: 'openai', model: 'gpt-4.1', host: 'api.openai.com' },
  { id: 'anthropic', model: 'claude-sonnet-4-5', host: 'api.anthropic.com' },
  { id: 'openrouter', model: 'z-ai/glm-4.7-flash', host: 'openrouter.ai' },
];
const PROVIDER_ERROR_TEXT = 'PROVIDER_ERROR_TEXT_SENTINEL_77';

d('PR brief model transport (Testcontainers pg)', () => {
  let pg: PgFixture;
  let workspaceId: string;
  let repoId: string;
  let seq = 1;
  const open: BriefHarness[] = [];

  async function harness(choice: { provider: ProviderId; model: string } | null): Promise<BriefHarness> {
    const h = await buildBriefApp({ pg, cloneRoot: '/nonexistent-brief-clones' });
    open.push(h);
    if (choice) {
      const res = await h.app.inject({
        method: 'PUT',
        url: '/settings',
        payload: { feature_models: { risk_brief: choice } },
      });
      expect(res.statusCode).toBe(200);
    } else {
      await clearFeatureModels(pg, workspaceId);
    }
    return h;
  }

  const newPr = () => addPr(pg, workspaceId, repoId, { number: seq++ });
  const get = (h: BriefHarness, prId: string) => h.app.inject({ method: 'GET', url: `/pulls/${prId}/brief` });
  async function post(h: BriefHarness, prId: string) {
    const res = await h.app.inject({ method: 'POST', url: `/pulls/${prId}/brief` });
    expect(h.llmCalls()).toBe(0);
    return res;
  }
  const parsed = (res: { statusCode: number; json: () => unknown }) => {
    expect(res.statusCode).toBe(200);
    return PrBriefResponse.parse(res.json());
  };
  const seen = (h: BriefHarness, n: number) => vi.waitFor(() => expect(h.transport.seen).toHaveLength(n));

  beforeAll(async () => {
    pg = await startPg();
    await seed(pg.handle.db);
    const [ws] = await pg.handle.db.select().from(t.workspaces).where(eq(t.workspaces.name, 'default'));
    workspaceId = ws!.id;
    repoId = await addRepo(pg, workspaceId, 'transportapp', null);
  }, 180_000);

  afterAll(async () => {
    await pg?.stop();
  });

  afterEach(async () => {
    await Promise.all(open.splice(0).map((h) => h.close()));
  });

  // ---------------------------------------------------------------- the model setting

  it('AC-36: without a setting the call goes to OpenRouter with deepseek/deepseek-v4-flash', async () => {
    const h = await harness(null);
    const res = parsed(await post(h, await newPr()));

    expect(h.transport.seen).toHaveLength(1);
    const req = h.transport.seen[0]!;
    expect(req.url).toContain('openrouter.ai');
    expect(req.body.model).toBe('deepseek/deepseek-v4-flash');
    expect(res.brief!.meta.provider).toBe('openrouter');
    expect(res.brief!.meta.model).toBe('deepseek/deepseek-v4-flash');
  });

  it('NFR-03: OpenRouter requests carry provider.require_parameters, usage accounting and the 1 500-token limit', async () => {
    const h = await harness(null);
    await post(h, await newPr());

    const body = h.transport.seen[0]!.body;
    expect(body.provider).toEqual({ require_parameters: true });
    expect(body.usage).toEqual({ include: true });
    expect(body.max_tokens).toBe(1500);
    expect(body.reasoning).toEqual({ effort: 'none' });
  });

  describe.each(PROVIDERS)('provider $id', ({ id, model, host }) => {
    const choice = { provider: id, model };

    it(`AC-35/NFR-04: one request to ${host} with the setting's model and the 1 500-token limit; attempts 1`, async () => {
      const h = await harness(choice);
      const prId = await newPr();

      const res = parsed(await post(h, prId));

      expect(h.transport.seen).toHaveLength(1);
      const req = h.transport.seen[0]!;
      expect(req.url).toContain(host);
      expect(req.body.model).toBe(model);
      expect(req.body.max_tokens).toBe(1500);
      expect(res.brief!.meta).toMatchObject({ provider: id, model, attempts: 1, tokens_in: 1000, tokens_out: 200 });
      expect(await storedBriefJson(pg, prId)).toEqual(res.brief);
      expect(h.llmCalls()).toBe(0);
    });

    it('NFR-04: the first request fails without an answer → one retry after a short backoff, attempts 2', async () => {
      const h = await harness(choice);
      h.transport.set(connectionError, ok());

      const pending = post(h, await newPr());
      await seen(h, 1);
      await h.timer.waitForPending(2); // the 90 s limit and the backoff
      await h.timer.advance(500);
      const res = parsed(await pending);

      expect(h.transport.seen).toHaveLength(2);
      expect(res.brief!.meta.attempts).toBe(2);
      expect(h.logger.briefLines).toHaveLength(1);
    });

    it('NFR-04/AC-77: every request fails without an answer → 3 requests, 502 provider_error, nothing stored', async () => {
      const h = await harness(choice);
      h.transport.set(connectionError);
      const prId = await newPr();

      const pending = post(h, prId);
      await seen(h, 1);
      await h.timer.waitForPending(2);
      await h.timer.advance(500);
      await seen(h, 2);
      await h.timer.waitForPending(2);
      await h.timer.advance(1_500);
      const res = await pending;

      expect(res.statusCode).toBe(502);
      expect(res.json().error.code).toBe('brief_generation_failed');
      expect(res.json().error.details).toEqual({ cause: 'provider_error' });
      expect(h.transport.seen).toHaveLength(3);
      expect(await storedBriefJson(pg, prId)).toBeUndefined();
      expect(h.logger.briefLines).toHaveLength(1);
      expect(h.logger.briefLines[0]!.obj).toMatchObject({ outcome: 'provider_error', attempts: 3 });
    });

    it('AC-77: an HTTP error answer (500) is not retried → 502 provider_error, the provider text stays out of the response and the log', async () => {
      const h = await harness(choice);
      h.transport.set(() => json(500, { error: { message: PROVIDER_ERROR_TEXT } }));

      const res = await post(h, await newPr());

      expect(res.statusCode).toBe(502);
      expect(res.json().error.details).toEqual({ cause: 'provider_error' });
      expect(h.transport.seen).toHaveLength(1);
      expect(res.body).not.toContain(PROVIDER_ERROR_TEXT);
      expect(JSON.stringify(h.logger.entries)).not.toContain(PROVIDER_ERROR_TEXT);
    });

    it('AC-77: an unknown model (404) → one request, 502 provider_error', async () => {
      const h = await harness(choice);
      h.transport.set(() => json(404, { error: { message: `model not found ${PROVIDER_ERROR_TEXT}`, type: 'not_found_error' } }));

      const res = await post(h, await newPr());

      expect(res.statusCode).toBe(502);
      expect(res.json().error.details).toEqual({ cause: 'provider_error' });
      expect(h.transport.seen).toHaveLength(1);
      expect(res.body).not.toContain(PROVIDER_ERROR_TEXT);
    });

    it.each([
      ['invalid', invalidAnswer],
      ['truncated', truncatedAnswer],
    ] as const)('AC-78: a %s answer → no re-ask, 502 invalid_answer, the earlier stored row unchanged', async (_name, bad) => {
      const h = await harness(choice);
      const prId = await newPr();
      h.transport.set(ok(), bad);
      const first = parsed(await post(h, prId));
      const stored = await storedBriefJson(pg, prId);

      const res = await post(h, prId);

      expect(res.statusCode).toBe(502);
      expect(res.json().error.details).toEqual({ cause: 'invalid_answer' });
      expect(h.transport.seen).toHaveLength(2); // one request for the first POST, one for this one
      expect(await storedBriefJson(pg, prId)).toEqual(stored);
      expect(stored).toEqual(first.brief);
    });

    it('NFR-08: an answer that never comes → 502 timeout after 90 s; the lock is released and a new POST is accepted', async () => {
      const h = await harness(choice);
      h.transport.set(never, ok());
      const prId = await newPr();

      const pending = post(h, prId);
      await seen(h, 1);
      await h.timer.waitForPending(1);
      await h.timer.advance(90_000);
      const res = await pending;

      expect(res.statusCode).toBe(502);
      expect(res.json().error.details).toEqual({ cause: 'timeout' });
      expect(h.timer.registered).toContain(90_000);
      expect(await storedBriefJson(pg, prId)).toBeUndefined();

      expect(parsed(await post(h, prId)).brief).not.toBeNull();
      expect(h.transport.seen).toHaveLength(2);
    });

    it('NFR-08: headers arrive and the body stalls → the same 90 s limit holds', async () => {
      const h = await harness(choice);
      h.transport.set(stalledBody);

      const pending = post(h, await newPr());
      await seen(h, 1);
      await h.timer.waitForPending(1);
      await h.timer.advance(90_000);
      const res = await pending;

      expect(res.statusCode).toBe(502);
      expect(res.json().error.details).toEqual({ cause: 'timeout' });
      expect(h.transport.seen).toHaveLength(1);
    });
  });

  // ---------------------------------------------------------------- answers and logs

  it('AC-78: a JSON answer wrapped in a code fence is repaired locally → one request, 200', async () => {
    const h = await harness(null);
    h.transport.set(ok('```json\n' + JSON.stringify(GOOD_ANSWER) + '\n```'));

    const res = parsed(await post(h, await newPr()));

    expect(h.transport.seen).toHaveLength(1);
    expect(res.brief!.summary).toBe(GOOD_ANSWER.summary);
    expect(res.brief!.meta.attempts).toBe(1);
  });

  it('AC-88: an answer that arrives after the timeout stores nothing and leaves exactly one brief: line', async () => {
    const h = await harness(null);
    const late = gate();
    // Ignores the abort on purpose: the answer is "in flight" and lands after the deadline.
    h.transport.set(async (req) => {
      await late.promise;
      return successResponse(req.url);
    });
    const prId = await newPr();

    const pending = post(h, prId);
    await seen(h, 1);
    await h.timer.waitForPending(1);
    await h.timer.advance(90_000);
    const res = await pending;
    expect(res.statusCode).toBe(502);
    expect(res.json().error.details).toEqual({ cause: 'timeout' });

    late.release();
    await h.timer.advance(0);

    expect(await storedBriefJson(pg, prId)).toBeUndefined();
    expect(h.logger.briefLines).toHaveLength(1);
    expect(h.logger.briefLines[0]!.obj.outcome).toBe('timeout');
    expect(parsed(await get(h, prId))).toEqual({ brief: null, stale: false });
  });

  it('NFR-01: GET makes no model request, before and after a generation', async () => {
    const h = await harness(null);
    const prId = await newPr();
    expect(parsed(await get(h, prId)).brief).toBeNull();
    parsed(await post(h, prId));
    expect(parsed(await get(h, prId)).brief).not.toBeNull();

    expect(h.transport.seen).toHaveLength(1);
    expect(h.llmCalls()).toBe(0);
  });
});
