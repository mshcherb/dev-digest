import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { asc, eq } from 'drizzle-orm';
import { startPg, dockerAvailable, type PgFixture } from './helpers/pg.js';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/platform/config.js';
import { seed } from '../src/db/seed.js';
import * as t from '../src/db/schema.js';
import { MockGitClient, MockGitHubClient } from '../src/adapters/mocks.js';

const hasDocker = await dockerAvailable();
const d = hasDocker ? describe : describe.skip;

/**
 * F11 — `PUT /agents/:id` with an optional `expected_version` (a precondition, never stored), and an
 * update that is atomic with its `agent_versions` snapshot: two overlapping updates never share a version
 * number and never lose a snapshot row.
 */
d('PUT /agents/:id: expected_version and concurrent updates (integration)', () => {
  let pg: PgFixture;

  beforeAll(async () => {
    pg = await startPg();
    await seed(pg.handle.db);
  }, 180_000);
  afterAll(async () => {
    await pg?.stop();
  });

  function makeApp() {
    const config = loadConfig({ ...process.env, NODE_ENV: 'test' } as NodeJS.ProcessEnv);
    return buildApp({
      config,
      db: pg.handle.db,
      overrides: { git: new MockGitClient(), github: new MockGitHubClient() },
    });
  }

  async function createAgent(app: Awaited<ReturnType<typeof makeApp>>) {
    const res = await app.inject({
      method: 'POST',
      url: '/agents',
      payload: { name: 'Versioned', provider: 'openai', model: 'm-0', system_prompt: 'prompt 0' },
    });
    return res.json() as { id: string; version: number };
  }

  const history = (agentId: string) =>
    pg.handle.db.select().from(t.agentVersions).where(eq(t.agentVersions.agentId, agentId)).orderBy(asc(t.agentVersions.version));

  /** Sessions of this database that wait for a lock (relation or row), as `pg_stat_activity` shows them. */
  async function waitForLockWaiters(count: number): Promise<void> {
    for (let i = 0; i < 400; i++) {
      const [row] = await pg.handle.sql`SELECT count(*)::int AS n FROM pg_stat_activity
        WHERE datname = current_database() AND wait_event_type = 'Lock'`;
      if ((row!.n as number) >= count) return;
      await new Promise((r) => setTimeout(r, 25));
    }
    throw new Error(`fewer than ${count} sessions wait for a lock`);
  }

  it('AC-88: a stale expected_version answers 409 agent_version_conflict and changes nothing', async () => {
    const app = await makeApp();
    const agent = await createAgent(app);
    // Someone else saved version 2 after the caller read version 1.
    await app.inject({ method: 'PUT', url: `/agents/${agent.id}`, payload: { model: 'm-other' } });

    const res = await app.inject({
      method: 'PUT',
      url: `/agents/${agent.id}`,
      payload: { model: 'm-promoted', system_prompt: 'promoted', expected_version: 1 },
    });

    expect(res.statusCode).toBe(409);
    expect(res.json().error.code).toBe('agent_version_conflict');
    const now = (await app.inject({ method: 'GET', url: `/agents/${agent.id}` })).json();
    expect(now).toMatchObject({ version: 2, model: 'm-other', system_prompt: 'prompt 0' });
    expect((await history(agent.id)).map((r) => r.version)).toEqual([1, 2]);
    await app.close();
  });

  it('G4: an empty body, or only expected_version, returns the agent unchanged; a stale one still gives 409', async () => {
    const app = await makeApp();
    const agent = await createAgent(app);

    // Expected: 200, same version, no new history row.
    const empty = await app.inject({ method: 'PUT', url: `/agents/${agent.id}`, payload: {} });
    expect(empty.statusCode).toBe(200);
    expect(empty.json()).toMatchObject({ id: agent.id, version: 1 });
    const only = await app.inject({ method: 'PUT', url: `/agents/${agent.id}`, payload: { expected_version: 1 } });
    expect(only.statusCode).toBe(200);
    expect(only.json()).toMatchObject({ version: 1 });
    expect((await history(agent.id)).map((r) => r.version)).toEqual([1]);

    const stale = await app.inject({ method: 'PUT', url: `/agents/${agent.id}`, payload: { expected_version: 7 } });
    expect(stale.statusCode).toBe(409);
    await app.close();
  });

  it('AC-88: a matching expected_version saves, bumps once, and is not stored', async () => {
    const app = await makeApp();
    const agent = await createAgent(app);

    const res = await app.inject({
      method: 'PUT',
      url: `/agents/${agent.id}`,
      payload: { model: 'm-next', expected_version: 1 },
    });

    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ version: 2, model: 'm-next' });
    expect(JSON.stringify((await history(agent.id)).map((r) => r.configJson))).not.toContain('expected_version');
    const bad = await app.inject({ method: 'PUT', url: `/agents/${agent.id}`, payload: { expected_version: 0 } });
    expect(bad.statusCode).toBe(422);
    const missing = await app.inject({
      method: 'PUT',
      url: `/agents/${crypto.randomUUID()}`,
      payload: { model: 'x', expected_version: 1 },
    });
    expect(missing.statusCode).toBe(404);
    await app.close();
  });

  it('AC-88: two parallel updates without expected_version both land, with consecutive versions that match the history', async () => {
    const app = await makeApp();
    const agent = await createAgent(app);
    // Reads pass, both writes queue behind the table lock: each started from version 1.
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    let acquired!: () => void;
    const has = new Promise<void>((r) => (acquired = r));
    const lock = pg.handle.sql.begin(async (sql) => {
      await sql.unsafe('LOCK TABLE agents IN SHARE MODE');
      acquired();
      await gate;
    });
    await has;
    const a = app.inject({ method: 'PUT', url: `/agents/${agent.id}`, payload: { model: 'm-a' } });
    const b = app.inject({ method: 'PUT', url: `/agents/${agent.id}`, payload: { model: 'm-b' } });
    await waitForLockWaiters(2);
    release();
    await lock;
    const [ra, rb] = await Promise.all([a, b]);

    expect([ra.statusCode, rb.statusCode]).toEqual([200, 200]);
    expect([ra.json().version, rb.json().version].sort()).toEqual([2, 3]);
    const rows = await history(agent.id);
    expect(rows.map((r) => r.version)).toEqual([1, 2, 3]);
    // each answer's version carries exactly the model that answer saved
    for (const r of [ra, rb]) {
      const row = rows.find((x) => x.version === r.json().version)!;
      expect((row.configJson as { model: string }).model).toBe(r.json().model);
    }
    const final = (await app.inject({ method: 'GET', url: `/agents/${agent.id}` })).json();
    expect(final.version).toBe(3);
    expect((rows[2]!.configJson as { model: string }).model).toBe(final.model);
    await app.close();
  });

  it('AC-88: two parallel updates with the same expected_version: one lands, the other gets 409', async () => {
    const app = await makeApp();
    const agent = await createAgent(app);
    const [ra, rb] = await Promise.all([
      app.inject({ method: 'PUT', url: `/agents/${agent.id}`, payload: { model: 'm-a', expected_version: 1 } }),
      app.inject({ method: 'PUT', url: `/agents/${agent.id}`, payload: { model: 'm-b', expected_version: 1 } }),
    ]);

    expect([ra.statusCode, rb.statusCode].sort()).toEqual([200, 409]);
    expect((await history(agent.id)).map((r) => r.version)).toEqual([1, 2]);
    expect((await app.inject({ method: 'GET', url: `/agents/${agent.id}` })).json().version).toBe(2);
    await app.close();
  });
});
