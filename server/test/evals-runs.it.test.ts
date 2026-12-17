/**
 * The eval run routes against a real Postgres (testcontainers) through `buildApp` and `inject`: the start
 * answers before any case ends, the stored run fields, no review rows, one run per agent under overlapping
 * starts, boot recovery of `running` runs, the newest-50 list, runs of deleted agents and the log lines.
 * No real key and no live model: the model transport is a recording double whose requests the test holds
 * and releases (`overrides.evals.fetch`), and every key it sees is a fake one.
 */
import { createHash } from 'node:crypto';
import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import { startPg, dockerAvailable, type PgFixture } from './helpers/pg.js';
import { successResponse } from './helpers/evals-transport.js';
import {
  EvalsFixtures,
  authHeaders,
  buildEvalsApp,
  expectation,
  holdTableLock,
  isFakeKeyHeader,
  reviewAnswer,
  seedWorkspaces,
  uniq,
  waitForUngrantedRelationLocks,
  type EvalsAppOptions,
  type EvalsHarness,
} from './helpers/evals-harness.js';
import * as t from '../src/db/schema.js';
import { datasetVersion } from '../src/modules/evals/domain/versions.js';
import { aggregate } from '../src/modules/evals/domain/metrics.js';
import { scoreCase } from '../src/modules/evals/domain/scoring.js';

const d = (await dockerAvailable()) ? describe : describe.skip;

const sha256 = (text: string) => createHash('sha256').update(text).digest('hex');

/** The finished-run log lines of one run id over any number of apps. */
const runLinesFor = (runId: string, ...apps: EvalsHarness[]) =>
  apps.flatMap((a) => a.logger.runLines).filter((l) => l.obj.run_id === runId);

d('eval runs (integration)', () => {
  let pg: PgFixture;
  let fx: EvalsFixtures;
  let ws1: string;
  let apps: EvalsHarness[] = [];

  beforeAll(async () => {
    pg = await startPg();
    const ws = await seedWorkspaces(pg);
    ws1 = ws.ws1;
    fx = new EvalsFixtures(pg, ws);
  }, 180_000);

  afterAll(async () => {
    await pg?.stop();
  });

  /** An app on the shared database; every app is closed and its recorded keys are checked after the test. */
  async function app(opts: Partial<EvalsAppOptions> = {}): Promise<EvalsHarness> {
    const built = await buildEvalsApp({ pg, ...opts });
    apps.push(built);
    return built;
  }

  let h: EvalsHarness;

  beforeEach(async () => {
    apps = [];
    h = await app();
  });

  afterEach(async () => {
    for (const a of apps) a.transport.releaseAll();
    for (const a of apps) await a.close();
    for (const a of apps) {
      // Every credential a request carried is one of the fake keys, and no `overrides.llm` double was used.
      expect(authHeaders(a.transport).every(isFakeKeyHeader)).toBe(true);
      expect(a.llmCalls()).toBe(0);
    }
  });

  /** An agent with `n` confirmed cases, each a copy of the default case (distinct hash by name). */
  async function agentWithCases(n: number, agentOver: { provider?: 'openai' | 'anthropic' | 'openrouter'; model?: string } = {}) {
    const agent = await fx.agent();
    if (agentOver.provider || agentOver.model) {
      await pg.handle.db
        .update(t.agents)
        .set({ provider: agentOver.provider ?? agent.provider, model: agentOver.model ?? agent.model })
        .where(eq(t.agents.id, agent.id));
    }
    const cases = [];
    for (let i = 0; i < n; i++) cases.push(await fx.evalCase(ws1, agent.id));
    return { agent, cases };
  }

  const rowsOf = (runId: string) =>
    pg.handle.db.select().from(t.evalRunResults).where(eq(t.evalRunResults.runId, runId));

  // ------------------------------------------------------------ AC-24

  it('AC-24: the start answers 202 with the run id while every model request is still held', async () => {
    const { agent, cases } = await agentWithCases(3);
    h.transport.holdAll();

    let answered: { status: number; body: any } | undefined;
    const start = h.post(`/agents/${agent.id}/eval-runs`).then((r) => (answered = r));
    await h.transport.waitForHeld(3);
    // The answer is there although no request has been answered: the run is not awaited.
    await vi.waitFor(() => expect(answered?.status).toBe(202), { timeout: 5_000 });
    await start;
    const runId = answered!.body.run_id as string;
    expect(h.transport.open).toHaveLength(3);
    expect(h.transport.held.every((r) => !r.settled)).toBe(true);

    // The run is stored with its whole snapshot and nothing is scored yet.
    const progress = (await h.get(`/eval-runs/${runId}?view=progress`)).body;
    expect(progress).toMatchObject({ id: runId, status: 'running', scope: 'full', case_count: 3, done: 0 });
    expect(progress.cases.map((c: { status: string }) => c.status)).toEqual(['pending', 'pending', 'pending']);
    expect((await rowsOf(runId)).map((r) => r.caseId).sort()).toEqual(cases.map((c) => c.id).sort());

    h.transport.releaseAll();
    expect((await h.waitForRun(runId)).status).toBe('completed');
    expect(h.transport.seen).toHaveLength(3);
    expect(authHeaders(h.transport).length).toBeGreaterThan(0);
  });

  // ------------------------------------------------------------ AC-28

  it('AC-28: the run detail shows every stored field of the run and its case, equal to the known values', async () => {
    const T0 = new Date('2026-12-17T12:00:00.000Z');
    let now = T0;
    const clocked = await app({ clock: { now: () => now } });
    const { agent, cases } = await agentWithCases(1, { provider: 'openrouter', model: 'vendor/model-y' });
    await pg.handle.db.update(t.agents).set({ version: 4, strategy: 'single-pass' }).where(eq(t.agents.id, agent.id));
    const [skill] = await pg.handle.db
      .insert(t.skills)
      .values({ workspaceId: ws1, name: uniq('skill'), description: 'skill desc', type: 'rubric', source: 'manual', body: 'SKILL BODY TEXT' })
      .returning();
    await pg.handle.db.insert(t.agentSkills).values({ agentId: agent.id, skillId: skill!.id, order: 0 });
    const c = cases[0]!;
    clocked.transport.holdAll();

    const start = await clocked.post(`/agents/${agent.id}/eval-runs`);
    expect(start.status).toBe(202);
    const runId = start.body.run_id as string;
    await clocked.transport.waitForHeld(1);
    now = new Date(T0.getTime() + 7_000);
    clocked.transport.releaseNext(reviewAnswer([{ file: 'src/a.ts', line: 2, title: 'Known title' }]), {
      tokensIn: 1234,
      tokensOut: 56,
      cost: 0.0123,
    });
    expect((await clocked.waitForRun(runId)).status).toBe('completed');

    const run = await clocked.runDetail(runId);
    expect(run).toMatchObject({
      id: runId,
      agent_id: agent.id,
      agent_name: agent.name,
      agent_deleted: false,
      agent_version: 4,
      scope: 'full',
      status: 'completed',
      fail_reason: null,
      provider: 'openrouter',
      model: 'vendor/model-y',
      strategy: 'single-pass',
      dataset_version: datasetVersion([{ id: c.id, state: 'confirmed', contentHash: c.contentHash }], sha256),
      case_count: 1,
      done: 1,
      tokens_in: 1234,
      tokens_out: 56,
      cost_usd: 0.0123,
      cost_complete: true,
      duration_ms: 7_000,
      started_at: T0.toISOString(),
      finished_at: new Date(T0.getTime() + 7_000).toISOString(),
      metrics: {
        recall: 1,
        precision: 1,
        grounding: 1,
        tp: 1,
        must_find_total: 1,
        fp: 0,
        kept: 1,
        dropped: 0,
        duplicates: 0,
        unlabelled: 0,
        passed: 1,
        scored: 1,
        errors: 0,
        total: 1,
      },
      snapshot: { system_prompt: agent.systemPrompt, skills: [{ id: skill!.id, name: skill!.name, version: 1, order: 0 }] },
    });
    expect(run.fingerprint).toMatch(/^[0-9a-f]{8,}$/);
    expect(run.snapshot.skills[0].text).toContain('SKILL BODY TEXT');
    expect(run.cases).toHaveLength(1);
    expect(run.cases[0]).toMatchObject({
      case_id: c.id,
      name: c.name,
      kind: 'must_find',
      position: 0,
      content_hash: c.contentHash,
      pr: { number: 7, title: 'PR title', author: 'ann', body: 'body' },
      diff: c.diff,
      expectations: [{ file: 'src/a.ts', start_line: 2, end_line: 2, severity: null, category: null, title: null, outcome: 'matched' }],
      status: 'scored',
      error_reason: null,
      passed: true,
      expected: 1,
      got: 1,
      dropped: [],
      duration_ms: 7_000,
      tokens_in: 1234,
      tokens_out: 56,
      cost_usd: 0.0123,
    });
    expect(run.cases[0].kept).toEqual([
      expect.objectContaining({ file: 'src/a.ts', start_line: 2, end_line: 2, title: 'Known title', label: 'matched', expectation_index: 0 }),
    ]);

    // The stored rows say the same, and the list holds the same summary.
    const [row] = await pg.handle.db.select().from(t.evalRuns).where(eq(t.evalRuns.id, runId));
    expect(row).toMatchObject({ provider: 'openrouter', model: 'vendor/model-y', agentVersion: 4, caseCount: 1, tokensIn: 1234, tokensOut: 56, costUsd: 0.0123, durationMs: 7_000 });
    const { snapshot: _s, cases: _c, ...summary } = run;
    const list = (await clocked.get(`/agents/${agent.id}/eval-runs`)).body;
    expect(list.runs).toEqual([summary]);
  });

  // ------------------------------------------------------------ AC-30

  it('AC-30: a completed run creates no review, finding or agent run and leaves last_reviewed_sha unchanged', async () => {
    const { agent } = await agentWithCases(2);
    const pull = await fx.pull();
    await fx.finding(pull.prId, ws1, agent.id, 'accepted');
    const snapshot = async () => ({
      reviews: await fx.count('reviews'),
      findings: await fx.count('findings'),
      agentRuns: await fx.count('agentRuns'),
      shas: (await pg.handle.db.select({ id: t.pullRequests.id, sha: t.pullRequests.lastReviewedSha }).from(t.pullRequests)).sort((a, b) =>
        a.id < b.id ? -1 : 1,
      ),
    });
    const before = await snapshot();
    expect(before.reviews).toBeGreaterThan(0);
    h.transport.set((req) => successResponse(req, reviewAnswer([{ file: 'src/a.ts', line: 2 }])));

    const start = await h.post(`/agents/${agent.id}/eval-runs`);
    expect(start.status).toBe(202);
    expect((await h.waitForRun(start.body.run_id)).status).toBe('completed');

    expect(h.transport.seen).toHaveLength(2);
    expect(await snapshot()).toEqual(before);
  });

  // ------------------------------------------------------------ AC-31

  it('AC-31: two overlapping starts of one agent give one 202 and one 409 eval_run_in_progress; the requests are those of one run', async () => {
    const { agent } = await agentWithCases(2);
    h.transport.holdAll();

    // Both starts pass their reads and queue at the insert behind a table lock; the unique index decides.
    const lock = await holdTableLock(pg, 'eval_runs', 'SHARE');
    const first = h.post(`/agents/${agent.id}/eval-runs`);
    const second = h.post(`/agents/${agent.id}/eval-runs`);
    await waitForUngrantedRelationLocks(pg, 'eval_runs', 2);
    await lock.release();
    const results = await Promise.all([first, second]);

    const accepted = results.filter((r) => r.status === 202);
    const refused = results.filter((r) => r.status === 409);
    expect(accepted).toHaveLength(1);
    expect(refused).toHaveLength(1);
    const runId = accepted[0]!.body.run_id as string;
    expect(refused[0]!.body.error.code).toBe('eval_run_in_progress');
    expect(refused[0]!.body.error.details).toEqual({ run_id: runId });

    const runs = await pg.handle.db.select().from(t.evalRuns).where(eq(t.evalRuns.agentId, agent.id));
    expect(runs.map((r) => r.id)).toEqual([runId]);

    await h.transport.waitForHeld(2);
    h.transport.releaseAll();
    expect((await h.waitForRun(runId)).status).toBe('completed');
    // The refused start made no model call: the requests are the two cases of the one run.
    expect(h.transport.seen).toHaveLength(2);
    expect(await rowsOf(runId)).toHaveLength(2);
    expect(runLinesFor(runId, h)).toHaveLength(1);
  });

  // ------------------------------------------------------------ AC-50

  it('AC-50: a run left `running` before boot becomes failed / interrupted, the scored result stays, the pending ones are errors, and a new run is accepted', async () => {
    const { agent, cases } = await agentWithCases(3);
    const runId = await fx.run(ws1, agent.id, cases.map((c) => c.id));
    const c0 = cases[0]!;
    await fx.runs.saveResult(ws1, runId, {
      caseId: c0.id,
      status: 'scored',
      errorReason: null,
      score: scoreCase('must_find', c0.expectations, { kept: [], dropped: [] }),
      kept: [],
      dropped: [],
      durationMs: 5,
      tokensIn: 10,
      tokensOut: 2,
      costUsd: 0.5,
    });
    expect((await h.get(`/eval-runs/${runId}?view=progress`)).body.status).toBe('running');

    const booted = await app();
    await booted.listen();
    await vi.waitFor(async () => expect((await booted.runDetail(runId)).status).toBe('failed'));

    const run = await booted.runDetail(runId);
    expect(run).toMatchObject({ id: runId, status: 'failed', fail_reason: 'interrupted', case_count: 3 });
    expect(run.metrics).toMatchObject({ recall: null, precision: null, grounding: null, scored: 1, errors: 2, total: 3 });
    expect(run.cases.map((c: { status: string; error_reason: string | null }) => [c.status, c.error_reason])).toEqual([
      ['scored', null],
      ['error', 'interrupted'],
      ['error', 'interrupted'],
    ]);
    expect(run.cases[0]).toMatchObject({ tokens_in: 10, tokens_out: 2, cost_usd: 0.5, duration_ms: 5 });
    expect(runLinesFor(runId, booted)).toHaveLength(1);
    expect(runLinesFor(runId, booted)[0]!.obj).toMatchObject({ status: 'failed', fail_reason: 'interrupted', agent_id: agent.id });

    // The slot of the agent is free again.
    const next = await booted.post(`/agents/${agent.id}/eval-runs`);
    expect(next.status).toBe(202);
    expect((await booted.waitForRun(next.body.run_id)).status).toBe('completed');
  });

  it('F6: an app that never listens (a second start that dies on EADDRINUSE) leaves a live run running', async () => {
    const { agent, cases } = await agentWithCases(2);
    const runId = await fx.run(ws1, agent.id, cases.map((c) => c.id));

    // Built and ready, but no listen: the port was taken, so this process never serves.
    const dying = await app();
    await new Promise((r) => setTimeout(r, 300));

    // Expected: the run of the live process is untouched.
    expect((await dying.runDetail(runId)).status).toBe('running');
    expect(runLinesFor(runId, dying)).toHaveLength(0);
  });

  it('F6: a run created after this process was built is not recovered when it starts to listen', async () => {
    const { agent, cases } = await agentWithCases(2);
    const booted = await app();
    // Started after the build (one second ahead keeps the order sure whatever the clocks do): a run of this process.
    const runId = await fx.run(ws1, agent.id, cases.map((c) => c.id), { startedAt: new Date(Date.now() + 1_000) });
    await booted.listen();
    await new Promise((r) => setTimeout(r, 300));

    expect((await booted.runDetail(runId)).status).toBe('running');
  });

  it('AC-50: a second app on the same database closes a held run of 5 cases; releasing one request stores nothing, aborts the others and sends no further case; one log line', async () => {
    const { agent } = await agentWithCases(5);
    h.transport.holdAll();
    const start = await h.post(`/agents/${agent.id}/eval-runs`);
    expect(start.status).toBe(202);
    const runId = start.body.run_id as string;
    await h.transport.waitForHeld(3);

    const second = await app();
    await second.listen();
    await vi.waitFor(async () => expect((await second.runDetail(runId)).status).toBe('failed'));

    const closed = await second.runDetail(runId);
    expect(closed).toMatchObject({ status: 'failed', fail_reason: 'interrupted', case_count: 5 });
    expect(closed.cases.map((c: { status: string; error_reason: string }) => `${c.status}/${c.error_reason}`)).toEqual(Array(5).fill('error/interrupted'));
    expect(runLinesFor(runId, h, second)).toHaveLength(1);

    // One in-flight request ends: its answer is dropped, the other two are aborted, no fourth request is sent.
    const released = h.transport.releaseNext();
    const others = h.transport.held.filter((r) => r !== released);
    expect(others).toHaveLength(2);
    await vi.waitFor(() => expect(others.every((r) => r.aborted)).toBe(true));
    expect(h.transport.held).toHaveLength(3);
    expect(h.transport.seen).toHaveLength(3);
    const rows = await rowsOf(runId);
    expect(rows).toHaveLength(5);
    expect(rows.every((r) => r.status === 'error' && r.errorReason === 'interrupted')).toBe(true);
    expect(rows.every((r) => r.tokensIn === 0 && r.passed === null)).toBe(true);
    expect(await second.runDetail(runId)).toEqual(closed);
    // Still exactly one line for the run over both loggers: the closed run writes nothing more.
    expect(runLinesFor(runId, h, second)).toHaveLength(1);
    expect(runLinesFor(runId, h)).toHaveLength(0);
  });

  // ------------------------------------------------------------ AC-54

  it('AC-54: 51 runs of an agent are listed as the newest 50, newest first, the oldest absent', async () => {
    const agent = await fx.agent();
    const base = Date.parse('2026-12-01T00:00:00.000Z');
    const ids: string[] = [];
    for (let i = 0; i < 51; i++) {
      const runId = await fx.run(ws1, agent.id, [crypto.randomUUID()], { startedAt: new Date(base + i * 60_000) });
      await fx.runs.finish(ws1, runId, {
        status: 'completed',
        failReason: null,
        metrics: aggregate([]),
        tokensIn: 0,
        tokensOut: 0,
        costUsd: 0,
        costComplete: true,
        durationMs: 1,
        finishedAt: new Date(base + i * 60_000 + 1),
      });
      ids.push(runId);
    }

    const res = await h.get(`/agents/${agent.id}/eval-runs`);

    expect(res.status).toBe(200);
    expect(res.body.runs.map((r: { id: string }) => r.id)).toEqual(ids.slice(1).reverse());
    expect(res.body.runs.map((r: { id: string }) => r.id)).not.toContain(ids[0]);
    expect(res.body.runs[0].started_at).toBe(new Date(base + 50 * 60_000).toISOString());
    expect(res.body.runs[49].started_at).toBe(new Date(base + 60_000).toISOString());
    // The list items carry the columns of the criterion.
    expect(res.body.runs[0]).toMatchObject({ scope: 'full', status: 'completed', model: 'model-x', dataset_version: 'ds', agent_version: 1 });
    expect(res.body.runs[0]).toHaveProperty('metrics');
    expect(res.body.runs[0]).toHaveProperty('cost_usd');
  });

  // ------------------------------------------------------------ AC-71

  it('AC-71: the run of a deleted agent is listed in the dashboard, marked deleted, and still opens', async () => {
    const { agent } = await agentWithCases(1);
    const kept = await fx.agent();
    const start = await h.post(`/agents/${agent.id}/eval-runs`);
    expect(start.status).toBe(202);
    await h.waitForRun(start.body.run_id);
    const before = await h.runDetail(start.body.run_id);

    await fx.deleteAgent(agent.id);

    const dashboard = (await h.get('/eval-dashboard')).body;
    expect(dashboard.runs.find((r: { id: string }) => r.id === start.body.run_id)).toMatchObject({
      agent_id: agent.id,
      agent_name: agent.name,
      agent_deleted: true,
      status: 'completed',
    });
    expect(dashboard.agents.map((a: { id: string }) => a.id)).not.toContain(agent.id);
    expect(dashboard.agents.map((a: { id: string }) => a.id)).toContain(kept.id);
    const opened = await h.get(`/eval-runs/${start.body.run_id}`);
    expect(opened.status).toBe(200);
    expect(opened.body).toEqual({ ...before, agent_deleted: true });
  });

  // ------------------------------------------------------------ NFR-08

  describe('NFR-08: one log line per run, with no text of the inputs', () => {
    const S = {
      diff: 'SENTINEL_DIFF_4f1',
      title: 'SENTINEL_TITLE_4f2',
      body: 'SENTINEL_BODY_4f3',
      author: 'SENTINEL_AUTHOR_4f4',
      skill: 'SENTINEL_SKILL_4f5',
      prompt: 'SENTINEL_PROMPT_4f6',
      caseName: 'SENTINEL_CASENAME_4f7',
      finding: 'SENTINEL_FINDING_4f8',
    };

    async function arrange() {
      const agent = await fx.agent();
      await pg.handle.db.update(t.agents).set({ systemPrompt: `You review code. ${S.prompt}` }).where(eq(t.agents.id, agent.id));
      const [skill] = await pg.handle.db
        .insert(t.skills)
        .values({ workspaceId: ws1, name: uniq('skill'), description: 'd', type: 'rubric', source: 'manual', body: `Rule: ${S.skill}` })
        .returning();
      await pg.handle.db.insert(t.agentSkills).values({ agentId: agent.id, skillId: skill!.id, order: 0 });
      for (let i = 0; i < 2; i++) {
        await fx.evalCase(ws1, agent.id, {
          name: `${S.caseName} ${i}`,
          prTitle: S.title,
          prBody: S.body,
          prAuthor: S.author,
          diff: `diff --git a/src/a.ts b/src/a.ts\n--- a/src/a.ts\n+++ b/src/a.ts\n@@ -1,2 +1,3 @@\n a\n+${S.diff}\n c`,
          expectations: [expectation('src/a.ts')],
        });
      }
      return agent;
    }

    const sentinelsIn = (text: string) => Object.values(S).filter((s) => text.includes(s));

    it('NFR-08: a completed run writes exactly one line with the counts and none of the sentinel texts', async () => {
      const agent = await arrange();
      h.transport.set((req) => successResponse(req, reviewAnswer([{ file: 'src/a.ts', line: 2, title: S.finding }])));

      const start = await h.post(`/agents/${agent.id}/eval-runs`);
      const runId = start.body.run_id as string;
      expect((await h.waitForRun(runId)).status).toBe('completed');

      // The sentinels really were in the inputs and in the answer ...
      const sent = JSON.stringify(h.transport.seen.map((s) => s.body));
      for (const s of [S.diff, S.title, S.body, S.skill, S.prompt]) expect(sent).toContain(s);
      expect(JSON.stringify((await h.runDetail(runId)).cases)).toContain(S.finding);
      // ... and in no log line.
      await vi.waitFor(() => expect(runLinesFor(runId, h)).toHaveLength(1));
      expect(runLinesFor(runId, h)[0]!.obj).toMatchObject({
        run_id: runId,
        agent_id: agent.id,
        scope: 'full',
        status: 'completed',
        cases_total: 2,
        cases_scored: 2,
        cases_error: 0,
        tokens_in: 2000,
        tokens_out: 400,
      });
      expect(h.logger.lines.length).toBeGreaterThan(0);
      expect(sentinelsIn(h.logger.text)).toEqual([]);
    });

    // The trigger raises on the result update: only on a scored result (the final write still works), or on every update.
    for (const [label, when] of [
      ['a result cannot be saved', `WHEN (NEW.status = 'scored')`],
      ['no write to the results works, not even the closing one', ''],
    ] as const) {
      it(`NFR-08: when ${label}, the run writes one failed / store_failed line and no sentinel text`, async () => {
        const agent = await arrange();
        h.transport.set((req) => successResponse(req, reviewAnswer([{ file: 'src/a.ts', line: 2, title: S.finding }])));
        const sql = pg.handle.sql;
        await sql.unsafe(`CREATE OR REPLACE FUNCTION evals_it_boom() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'evals it boom'; END $$`);
        await sql.unsafe(`CREATE TRIGGER evals_it_boom BEFORE UPDATE ON eval_run_results FOR EACH ROW ${when} EXECUTE FUNCTION evals_it_boom()`);
        let runId = '';
        try {
          const start = await h.post(`/agents/${agent.id}/eval-runs`);
          expect(start.status).toBe(202);
          runId = start.body.run_id as string;
          await vi.waitFor(() => expect(runLinesFor(runId, h)).toHaveLength(1), { timeout: 10_000 });
        } finally {
          await sql.unsafe(`DROP TRIGGER IF EXISTS evals_it_boom ON eval_run_results`);
          await sql.unsafe(`DROP FUNCTION IF EXISTS evals_it_boom()`);
        }

        expect(runLinesFor(runId, h)[0]!.obj).toMatchObject({ run_id: runId, agent_id: agent.id, status: 'failed', fail_reason: 'store_failed', cases_scored: 0 });
        expect(JSON.stringify(h.transport.seen.map((r) => r.body))).toContain(S.diff);
        expect(sentinelsIn(h.logger.text)).toEqual([]);
        if (when) {
          expect((await h.waitForRun(runId)).status).toBe('failed');
          expect((await h.runDetail(runId)).fail_reason).toBe('store_failed');
        } else {
          // The closing write failed too: the run stays `running` until the next boot closes it (AC-52).
          expect((await h.runDetail(runId)).status).toBe('running');
          const restarted = await app();
          await restarted.listen();
          await vi.waitFor(async () => expect((await restarted.runDetail(runId)).fail_reason).toBe('interrupted'));
        }
        expect(sentinelsIn(apps.map((a) => a.logger.text).join(''))).toEqual([]);
      });
    }
  });
});
