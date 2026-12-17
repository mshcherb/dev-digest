import { describe, it, expect, afterAll } from 'vitest';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/platform/config.js';
import { MockGitHubClient, MockLLMProvider } from '../src/adapters/mocks.js';

/**
 * No-DB route smoke tests via app.inject(). `/health` and the validation/error
 * envelope don't touch the database (postgres-js connects lazily), so these run
 * without Docker. DB-backed routes are covered in integration.test.ts.
 */
const config = loadConfig({ ...process.env, NODE_ENV: 'test' } as NodeJS.ProcessEnv);

describe('routes (no DB)', () => {
  it('unexpected 5xx errors hide their message; 4xx keep it', async () => {
    const app = await buildApp({ config });
    app.get('/__boom', async () => {
      throw new Error('relation "secret_table" at /home/x does not exist');
    });
    app.get('/__too-large', async () => {
      throw Object.assign(new Error('Body too large'), { statusCode: 413 });
    });
    const boom = await app.inject({ method: 'GET', url: '/__boom' });
    expect(boom.statusCode).toBe(500);
    expect(boom.json()).toEqual({ error: { code: 'internal_error', message: 'Internal error' } });
    const large = await app.inject({ method: 'GET', url: '/__too-large' });
    expect(large.statusCode).toBe(413);
    expect(large.json().error).toEqual({ code: 'payload_too_large', message: 'Body too large' });
    await app.close();
  });

  it('Fastify 4xx errors carry a client error code', async () => {
    const app = await buildApp({ config });
    app.get('/__limited', async () => {
      throw Object.assign(new Error('Slow down'), { statusCode: 429 });
    });
    const limited = await app.inject({ method: 'GET', url: '/__limited' });
    expect(limited.statusCode).toBe(429);
    expect(limited.json().error.code).toBe('rate_limited');

    const post = (payload: string) =>
      app.inject({
        method: 'POST',
        url: '/settings/test-connection',
        headers: { 'content-type': 'application/json' },
        payload,
      });
    const malformed = await post('{ nope');
    expect(malformed.statusCode).toBe(400);
    expect(malformed.json().error.code).toBe('bad_request');
    const oversized = await post(JSON.stringify({ provider: 'x'.repeat(1_100_000) }));
    expect(oversized.statusCode).toBe(413);
    expect(oversized.json().error.code).toBe('payload_too_large');
    await app.close();
  });

  it('GET /health → ok', async () => {
    const app = await buildApp({ config });
    const res = await app.inject({ method: 'GET', url: '/health' });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ status: 'ok' });
    await app.close();
  });

  it('POST /settings/test-connection (github) returns structured ConnTestResult', async () => {
    const app = await buildApp({
      config,
      overrides: { github: new MockGitHubClient({ login: 'octocat' }) },
    });
    const res = await app.inject({
      method: 'POST',
      url: '/settings/test-connection',
      payload: { provider: 'github' },
    });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.provider).toBe('github');
    expect(body.ok).toBe(true);
    expect(body.message).toContain('octocat');
    await app.close();
  });

  it('POST /settings/test-connection (openai) uses injected LLM listModels', async () => {
    const app = await buildApp({
      config,
      overrides: {
        llm: { openai: new MockLLMProvider('openai', { models: [{ id: 'gpt-4.1', provider: 'openai' }] }) },
      },
    });
    const res = await app.inject({
      method: 'POST',
      url: '/settings/test-connection',
      payload: { provider: 'openai' },
    });
    expect(res.json().ok).toBe(true);
    await app.close();
  });

  it('returns 422 structured error on invalid body', async () => {
    const app = await buildApp({ config });
    const res = await app.inject({
      method: 'POST',
      url: '/settings/test-connection',
      payload: { provider: 'not-a-provider' },
    });
    expect(res.statusCode).toBe(422);
    expect(res.json().error.code).toBe('validation_error');
    await app.close();
  });
  it('NFR-07: every eval route answers 422 for a malformed id before touching the database', async () => {
    const app = await buildApp({ config });
    const good = '00000000-0000-4000-8000-000000000001';
    const routes: { method: 'GET' | 'POST' | 'PATCH' | 'DELETE'; url: string; payload?: object }[] = [
      { method: 'GET', url: '/findings/nope/eval-case' },
      { method: 'POST', url: '/findings/nope/eval-case', payload: { name: 'n', expectations: [{ file: 'a', start_line: null, end_line: null, severity: null, category: null, title: null }] } },
      { method: 'GET', url: '/pulls/nope/eval-cases' },
      { method: 'GET', url: '/agents/nope/eval-cases' },
      { method: 'GET', url: '/eval-cases/nope' },
      { method: 'PATCH', url: '/eval-cases/nope', payload: {} },
      { method: 'DELETE', url: '/eval-cases/nope' },
      { method: 'POST', url: '/eval-cases/nope/confirm' },
      { method: 'POST', url: '/agents/nope/eval-runs' },
      { method: 'GET', url: '/agents/nope/eval-runs' },
      { method: 'GET', url: '/eval-runs/nope' },
      { method: 'GET', url: `/eval-runs/compare?old=nope&new=${good}` },
      { method: 'GET', url: `/eval-runs/compare?old=${good}&new=nope` },
      { method: 'GET', url: `/eval-runs/${good}?view=everything` },
    ];
    const statuses = await Promise.all(
      routes.map(async (r) => (await app.inject({ method: r.method, url: r.url, ...(r.payload ? { payload: r.payload } : {}) })).statusCode),
    );
    // every route rejects the malformed id (or query) with 422, none reaches the database (that would be 500)
    expect(statuses).toEqual(routes.map(() => 422));
    await app.close();
  });
});
