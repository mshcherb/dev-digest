/**
 * The eval case routes against a real Postgres (testcontainers) through `buildApp` and `inject`: the preview and
 * the save of a case from a decided finding, the unique case per finding under two overlapping saves, cases that
 * outlive their PR, runs that outlive their case and agent, and the workspace scope of every eval route.
 * No real key and no live model: the model transport is a recording double (`overrides.evals.fetch`).
 */
import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach } from 'vitest';
import { eq } from 'drizzle-orm';
import { startPg, dockerAvailable, type PgFixture } from './helpers/pg.js';
import { ok } from './helpers/evals-transport.js';
import {
  EvalsFixtures,
  authHeaders,
  buildEvalsApp,
  holdTableLock,
  isFakeKeyHeader,
  reviewAnswer,
  seedWorkspaces,
  waitForUngrantedRelationLocks,
  type EvalsHarness,
} from './helpers/evals-harness.js';
import * as t from '../src/db/schema.js';

const d = (await dockerAvailable()) ? describe : describe.skip;

const MALFORMED = 'not-a-uuid';
const manualBody = (over: Record<string, unknown> = {}) => ({
  name: 'By hand',
  kind: 'must_find',
  diff: '--- a/src/m.ts\n+++ b/src/m.ts\n@@ -1,2 +1,3 @@\n keep\n+added\n tail\n',
  expectations: [{ file: 'src/m.ts', start_line: 2, end_line: 2, severity: null, category: null, title: null }],
  ...over,
});
const bodyFor = (file = 'src/a.ts') => ({
  name: 'My case',
  expectations: [{ file, start_line: 2, end_line: 2, severity: null, category: null, title: null }],
});

d('eval case routes (integration)', () => {
  let pg: PgFixture;
  let fx: EvalsFixtures;
  let ws1: string;
  let ws2: string;
  let h: EvalsHarness;

  beforeAll(async () => {
    pg = await startPg();
    const ws = await seedWorkspaces(pg);
    ws1 = ws.ws1;
    ws2 = ws.ws2;
    fx = new EvalsFixtures(pg, ws);
  }, 180_000);

  afterAll(async () => {
    await pg?.stop();
  });

  beforeEach(async () => {
    h = await buildEvalsApp({ pg });
  });

  afterEach(async () => {
    await h.close();
  });

  /** An agent, a PR with stored patches and one finding of the agent's review. */
  async function decided(decision: 'accepted' | 'dismissed' | null, agentId?: string | null) {
    const agent = agentId === undefined ? await fx.agent() : null;
    const pull = await fx.pull();
    const finding = await fx.finding(pull.prId, ws1, agentId === undefined ? agent!.id : agentId, decision);
    return { agent, pull, finding };
  }

  // ------------------------------------------------------------ AC-03: the preview

  describe('preview', () => {
    it('AC-03: the preview of an accepted finding is read from Postgres: must_find, the file section only, nothing stored', async () => {
      const { agent, finding } = await decided('accepted');
      const before = await fx.count('evalCases');

      const res = await h.get(`/findings/${finding.id}/eval-case`);

      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({
        finding_id: finding.id,
        agent: { id: agent!.id, name: agent!.name },
        kind: 'must_find',
        state: 'confirmed',
        expectation: { file: 'src/a.ts', start_line: 2, end_line: 2, severity: 'warning', category: 'bug', title: 'Finding title' },
        pr: { number: 7, title: 'PR title', author: 'ann', body: 'PR body' },
        diff_source: 'stored_patches',
        warnings: ['stored_patches'],
      });
      // Exact path: the section of `src/a.tsx` is not part of the excerpt.
      expect(res.body.diff).toContain('+++ b/src/a.ts\n');
      expect(res.body.diff).not.toContain('a.tsx');
      expect(res.body.diff).not.toContain('TSX-ONLY-LINE');
      expect(await fx.count('evalCases')).toBe(before);
      expect(await fx.evalCaseRows(finding.id)).toEqual([]);
    });

    it('AC-03: the preview of a dismissed finding is a must_not_flag draft', async () => {
      const { finding } = await decided('dismissed');
      const res = await h.get(`/findings/${finding.id}/eval-case`);
      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({ kind: 'must_not_flag', state: 'draft' });
    });

    it('AC-03: a finding that is neither accepted nor dismissed answers eval_finding_not_decided, in preview and save, and stores nothing', async () => {
      const { finding } = await decided(null);
      const before = await fx.count('evalCases');

      const preview = await h.get(`/findings/${finding.id}/eval-case`);
      const save = await h.post(`/findings/${finding.id}/eval-case`, bodyFor());

      expect(preview.status).toBe(409);
      expect(preview.body.error.code).toBe('eval_finding_not_decided');
      expect(save.status).toBe(409);
      expect(save.body.error.code).toBe('eval_finding_not_decided');
      expect(await fx.count('evalCases')).toBe(before);
    });

    it('AC-03: a finding of a review without an agent answers eval_finding_agent_missing, in preview and save', async () => {
      const { finding } = await decided('accepted', null);
      const before = await fx.count('evalCases');

      const preview = await h.get(`/findings/${finding.id}/eval-case`);
      const save = await h.post(`/findings/${finding.id}/eval-case`, bodyFor());

      expect(preview.status).toBe(409);
      expect(preview.body.error.code).toBe('eval_finding_agent_missing');
      expect(save.status).toBe(409);
      expect(save.body.error.code).toBe('eval_finding_agent_missing');
      expect(await fx.count('evalCases')).toBe(before);
    });

    it('AC-03: a finding of a review whose agent was deleted answers eval_finding_agent_missing', async () => {
      const agent = await fx.agent();
      const pull = await fx.pull();
      const finding = await fx.finding(pull.prId, ws1, agent.id, 'accepted');
      await fx.deleteAgent(agent.id);

      const res = await h.get(`/findings/${finding.id}/eval-case`);
      expect(res.status).toBe(409);
      expect(res.body.error.code).toBe('eval_finding_agent_missing');
    });

    it('AC-03: a finding of a file with no stored patch answers eval_diff_unavailable', async () => {
      const agent = await fx.agent();
      const pull = await fx.pull(ws1, 7, [{ path: 'src/a.ts', additions: 1, deletions: 0, patch: null }]);
      const finding = await fx.finding(pull.prId, ws1, agent.id, 'accepted');
      const res = await h.get(`/findings/${finding.id}/eval-case`);
      expect(res.status).toBe(409);
      expect(res.body.error.code).toBe('eval_diff_unavailable');
    });
  });

  // ------------------------------------------------------------ save

  describe('save', () => {
    it('AC-04: saving the preview of an accepted finding stores a confirmed must_find case of the review agent', async () => {
      const { agent, pull, finding } = await decided('accepted');

      const res = await h.post(`/findings/${finding.id}/eval-case`, bodyFor());

      expect(res.status).toBe(201);
      expect(res.body).toMatchObject({
        agent_id: agent!.id,
        name: 'My case',
        kind: 'must_find',
        state: 'confirmed',
        pr: { number: 7, title: 'PR title', author: 'ann', body: 'PR body' },
        provenance: {
          finding_id: finding.id,
          repo: pull.fullName,
          pr_number: 7,
          head_sha: 'head-1',
          decision: 'accepted',
          diff_source: 'stored_patches',
        },
      });
      expect(res.body.diff).not.toContain('a.tsx');
      expect((await h.get(`/eval-cases/${res.body.id}`)).body).toEqual(res.body);
      expect((await h.get(`/pulls/${pull.prId}/eval-cases`)).body).toEqual({
        cases: [{ finding_id: finding.id, case_id: res.body.id, agent_id: agent!.id }],
      });
    });

    it('AC-05: saving the preview of a dismissed finding stores a must_not_flag draft', async () => {
      const { finding } = await decided('dismissed');
      const res = await h.post(`/findings/${finding.id}/eval-case`, bodyFor());
      expect(res.status).toBe(201);
      expect(res.body).toMatchObject({ kind: 'must_not_flag', state: 'draft', provenance: { decision: 'dismissed' } });
    });

    it('AC-12: two overlapping saves of one finding leave one case: one 201 and one 409 eval_case_exists with the case id', async () => {
      const { finding } = await decided('accepted');

      // Both requests pass the "does a case exist" read, then queue at the insert behind a table lock,
      // so the unique index decides (not the order of two independent requests).
      const lock = await holdTableLock(pg, 'eval_cases', 'SHARE');
      const first = h.post(`/findings/${finding.id}/eval-case`, bodyFor());
      const second = h.post(`/findings/${finding.id}/eval-case`, bodyFor());
      await waitForUngrantedRelationLocks(pg, 'eval_cases', 2);
      await lock.release();
      const results = await Promise.all([first, second]);

      const created = results.filter((r) => r.status === 201);
      const refused = results.filter((r) => r.status === 409);
      expect(created).toHaveLength(1);
      expect(refused).toHaveLength(1);
      expect(refused[0]!.body.error.code).toBe('eval_case_exists');
      expect(refused[0]!.body.error.details).toEqual({ case_id: created[0]!.body.id });
      const rows = await fx.evalCaseRows(finding.id);
      expect(rows).toHaveLength(1);
      expect(rows[0]!.id).toBe(created[0]!.body.id);
    });

    it('AC-12: a save after the case exists answers eval_case_exists with the same id', async () => {
      const { finding } = await decided('accepted');
      const first = await h.post(`/findings/${finding.id}/eval-case`, bodyFor());
      const again = await h.post(`/findings/${finding.id}/eval-case`, bodyFor());
      expect(again.status).toBe(409);
      expect(again.body.error).toMatchObject({ code: 'eval_case_exists', details: { case_id: first.body.id } });
      expect(await fx.evalCaseRows(finding.id)).toHaveLength(1);
    });
  });

  // ------------------------------------------------------------ AC-14: the case outlives its source

  it('AC-14: after the decision changes and the PR is deleted, the case is unchanged and still runs from its frozen input', async () => {
    const { agent, pull, finding } = await decided('accepted');
    const saved = await h.post(`/findings/${finding.id}/eval-case`, bodyFor());
    expect(saved.status).toBe(201);

    // The finding is turned around, then the PR (with its reviews and findings) goes.
    await pg.handle.db.update(t.findings).set({ acceptedAt: null, dismissedAt: new Date() }).where(eq(t.findings.id, finding.id));
    await fx.deletePull(pull.prId);
    expect(await pg.handle.db.select().from(t.findings).where(eq(t.findings.id, finding.id))).toEqual([]);

    const after = await h.get(`/eval-cases/${saved.body.id}`);
    expect(after.status).toBe(200);
    expect(after.body).toEqual(saved.body);

    h.transport.set(ok(reviewAnswer([{ file: 'src/a.ts', line: 2 }])));
    const start = await h.post(`/agents/${agent!.id}/eval-runs`, { case_id: saved.body.id });
    expect(start.status).toBe(202);
    const progress = await h.waitForRun(start.body.run_id);
    expect(progress.status).toBe('completed');

    const run = await h.runDetail(start.body.run_id);
    expect(run.cases).toHaveLength(1);
    expect(run.cases[0]).toMatchObject({
      case_id: saved.body.id,
      status: 'scored',
      passed: true,
      pr: { number: 7, title: 'PR title', author: 'ann', body: 'PR body' },
    });
    expect(run.cases[0].diff).toBe(saved.body.diff);
    // The request carried the frozen diff, and every key sent is the fake one.
    expect(h.transport.seen).toHaveLength(1);
    expect(JSON.stringify(h.transport.seen[0]!.body)).toContain('+b');
    expect(authHeaders(h.transport).length).toBeGreaterThan(0);
    expect(authHeaders(h.transport).every(isFakeKeyHeader)).toBe(true);
  });

  // ------------------------------------------------------------ AC-21 / AC-22

  it('AC-21: deleting a case answers 200 and leaves the run detail of the earlier run unchanged', async () => {
    const agent = await fx.agent();
    const c = await fx.evalCase(ws1, agent.id);
    h.transport.set(ok(reviewAnswer([{ file: 'src/a.ts', line: 2 }])));
    const start = await h.post(`/agents/${agent.id}/eval-runs`);
    expect(start.status).toBe(202);
    await h.waitForRun(start.body.run_id);
    const before = await h.runDetail(start.body.run_id);
    const listBefore = (await h.get(`/agents/${agent.id}/eval-runs`)).body;
    expect(before.cases).toHaveLength(1);

    const del = await h.del(`/eval-cases/${c.id}`);

    expect(del).toEqual({ status: 200, body: { ok: true } });
    expect((await h.get(`/eval-cases/${c.id}`)).status).toBe(404);
    expect((await h.get(`/agents/${agent.id}/eval-cases`)).body.cases).toEqual([]);
    expect(await h.runDetail(start.body.run_id)).toEqual(before);
    expect((await h.get(`/agents/${agent.id}/eval-runs`)).body).toEqual(listBefore);
    expect(await pg.handle.db.select().from(t.evalRunResults).where(eq(t.evalRunResults.runId, start.body.run_id))).toHaveLength(1);
  });

  it('AC-22: deleting an agent deletes its cases and keeps its runs readable, marked as deleted', async () => {
    const agent = await fx.agent();
    const c = await fx.evalCase(ws1, agent.id);
    const start = await h.post(`/agents/${agent.id}/eval-runs`);
    expect(start.status).toBe(202);
    await h.waitForRun(start.body.run_id);
    const before = await h.runDetail(start.body.run_id);
    expect(before.agent_deleted).toBe(false);

    const del = await h.del(`/agents/${agent.id}`);

    expect(del.status).toBe(200);
    expect((await h.get(`/eval-cases/${c.id}`)).status).toBe(404);
    expect(await pg.handle.db.select().from(t.evalCases).where(eq(t.evalCases.agentId, agent.id))).toEqual([]);
    const after = await h.get(`/eval-runs/${start.body.run_id}`);
    expect(after.status).toBe(200);
    expect(after.body).toEqual({ ...before, agent_deleted: true });
    const dashboard = (await h.get('/eval-dashboard')).body;
    expect(dashboard.runs.find((r: { id: string }) => r.id === start.body.run_id)).toMatchObject({ agent_deleted: true });
  });

  // ------------------------------------------------------------ NFR-01

  it('NFR-01: preview, save, edit, confirm, reads and compare make 0 model requests; every key sent is a fake one', async () => {
    // Two real full runs are the only requests: they give the compare something to compare.
    const agent = await fx.agent();
    await fx.evalCase(ws1, agent.id);
    h.transport.set(ok(reviewAnswer([{ file: 'src/a.ts', line: 2 }])));
    const runIds: string[] = [];
    for (let i = 0; i < 2; i++) {
      const start = await h.post(`/agents/${agent.id}/eval-runs`);
      expect(start.status).toBe(202);
      await h.waitForRun(start.body.run_id);
      runIds.push(start.body.run_id);
    }
    const sent = h.transport.seen.length;
    expect(sent).toBe(2);

    const accepted = await decided('accepted');
    const dismissed = await decided('dismissed');
    const r = [
      await h.get(`/findings/${accepted.finding.id}/eval-case`),
      await h.post(`/findings/${accepted.finding.id}/eval-case`, bodyFor()),
      await h.post(`/findings/${dismissed.finding.id}/eval-case`, bodyFor()),
    ];
    expect(r.map((x) => x.status)).toEqual([200, 201, 201]);
    const draftId = r[2]!.body.id as string;
    const edit = await h.patch(`/eval-cases/${draftId}`, { name: 'Renamed', note: 'a note' });
    const confirm = await h.post(`/eval-cases/${draftId}/confirm`);
    expect([edit.status, confirm.status]).toEqual([200, 200]);
    expect(confirm.body.state).toBe('confirmed');
    const reads = [
      await h.get(`/eval-cases/${draftId}`),
      await h.get(`/agents/${agent.id}/eval-cases`),
      await h.get(`/agents/${accepted.agent!.id}/eval-cases`),
      await h.get(`/pulls/${accepted.pull.prId}/eval-cases`),
      await h.get(`/agents/${agent.id}/eval-runs`),
      await h.get(`/eval-runs/${runIds[0]}`),
      await h.get(`/eval-runs/${runIds[1]}?view=progress`),
      await h.get('/eval-dashboard'),
    ];
    expect(reads.map((x) => x.status)).toEqual(reads.map(() => 200));
    const compare = await h.get(`/eval-runs/compare?old=${runIds[0]}&new=${runIds[1]}`);
    expect(compare.status).toBe(200);

    expect(h.transport.seen).toHaveLength(sent);
    expect(h.llmCalls()).toBe(0);
    const auth = authHeaders(h.transport);
    expect(auth.length).toBe(sent);
    expect(auth.every(isFakeKeyHeader)).toBe(true);
  });

  // ------------------------------------------------------------ P3: Case Editor

  it('AC-81: a case by hand is stored normalised, then edited with a new diff; unreadable pastes are refused with the codes of AC-82 and AC-09', async () => {
    const agent = await fx.agent();
    const made = await h.post(`/agents/${agent.id}/eval-cases`, manualBody({ pr_title: 'Typed title' }));
    expect(made.status).toBe(201);
    // No `diff --git` line was pasted: the server added it, and a case by hand has no provenance.
    expect(made.body).toMatchObject({
      kind: 'must_find', state: 'confirmed', provenance: null, agent_id: agent.id,
      pr: { number: null, title: 'Typed title', author: null, body: null },
    });
    expect(made.body.diff.startsWith('diff --git a/src/m.ts b/src/m.ts\n--- a/src/m.ts')).toBe(true);
    expect((await h.get(`/eval-cases/${made.body.id}`)).body).toEqual(made.body);

    const draft = await h.post(`/agents/${agent.id}/eval-cases`, manualBody({ kind: 'must_not_flag' }));
    expect([draft.status, draft.body.state]).toEqual([201, 'draft']);

    // AC-83: the expectation lost its file; nothing is stored.
    const gone = await h.patch(`/eval-cases/${made.body.id}`, { diff: manualBody().diff.replace(/src\/m\.ts/g, 'src/other.ts') });
    expect([gone.status, gone.body.error.code, gone.body.error.details]).toEqual([422, 'validation_error', { expectation: 0, reason: 'unknown_file' }]);
    expect((await h.get(`/eval-cases/${made.body.id}`)).body).toEqual(made.body);
    const edited = await h.patch(`/eval-cases/${made.body.id}`, { diff: manualBody().diff.replace('+added', '+changed'), pr_body: 'Body' });
    expect(edited.status).toBe(200);
    expect(edited.body.diff).toContain('+changed');
    expect(edited.body.pr.body).toBe('Body');
    expect(edited.body.content_hash).not.toBe(made.body.content_hash);

    const text = await h.post(`/agents/${agent.id}/eval-cases`, manualBody({ diff: 'just text' }));
    expect([text.status, text.body.error.code]).toEqual([422, 'validation_error']);
    const huge = await h.post(`/agents/${agent.id}/eval-cases`, manualBody({ diff: `--- a/src/m.ts\n+++ b/src/m.ts\n@@ -1,2 +1,3 @@\n keep\n+${'x'.repeat(100_000)}\n tail\n` }));
    expect([huge.status, huge.body.error.code]).toEqual([422, 'eval_diff_too_large']);
    expect((await h.get(`/agents/${agent.id}/eval-cases`)).body.cases).toHaveLength(2);
  });

  // ------------------------------------------------------------ NFR-07

  describe('NFR-07: workspace scope of every eval route', () => {
    interface Row {
      route: string;
      /** The request with a malformed id; `null` when the route takes no id. */
      malformed: string | null;
      /** The request with the id of a real row of the other workspace. */
      foreign: string | null;
      body?: unknown;
    }

    const foreignIds = {} as {
      agent: string;
      pull: string;
      finding: string;
      caseId: string;
      runA: string;
      runB: string;
    };

    beforeAll(async () => {
      const agent = await fx.agent(ws2, 'Foreign agent');
      const pull = await fx.pull(ws2);
      const finding = await fx.finding(pull.prId, ws2, agent.id, 'accepted');
      const foreignCase = await fx.evalCase(ws2, agent.id, { name: 'FOREIGN CASE', state: 'draft' });
      const runA = await fx.run(ws2, agent.id);
      // One `running` run per agent (partial unique index); the boot recovery of the app closes both, which is fine here.
      const runB = await fx.run(ws2, (await fx.agent(ws2, 'Foreign agent 2')).id);
      Object.assign(foreignIds, { agent: agent.id, pull: pull.prId, finding: finding.id, caseId: foreignCase.id, runA, runB });
    });

    const rows = (): Row[] => [
      { route: 'GET /findings/:id/eval-case', malformed: `/findings/${MALFORMED}/eval-case`, foreign: `/findings/${foreignIds.finding}/eval-case` },
      { route: 'POST /findings/:id/eval-case', malformed: `/findings/${MALFORMED}/eval-case`, foreign: `/findings/${foreignIds.finding}/eval-case`, body: bodyFor() },
      { route: 'GET /pulls/:id/eval-cases', malformed: `/pulls/${MALFORMED}/eval-cases`, foreign: `/pulls/${foreignIds.pull}/eval-cases` },
      { route: 'POST /agents/:id/eval-cases', malformed: `/agents/${MALFORMED}/eval-cases`, foreign: `/agents/${foreignIds.agent}/eval-cases`, body: manualBody() },
      { route: 'GET /agents/:id/eval-cases', malformed: `/agents/${MALFORMED}/eval-cases`, foreign: `/agents/${foreignIds.agent}/eval-cases` },
      { route: 'GET /eval-cases/:id', malformed: `/eval-cases/${MALFORMED}`, foreign: `/eval-cases/${foreignIds.caseId}` },
      { route: 'PATCH /eval-cases/:id', malformed: `/eval-cases/${MALFORMED}`, foreign: `/eval-cases/${foreignIds.caseId}`, body: { name: 'HACKED' } },
      { route: 'DELETE /eval-cases/:id', malformed: `/eval-cases/${MALFORMED}`, foreign: `/eval-cases/${foreignIds.caseId}` },
      { route: 'POST /eval-cases/:id/confirm', malformed: `/eval-cases/${MALFORMED}/confirm`, foreign: `/eval-cases/${foreignIds.caseId}/confirm` },
      { route: 'POST /agents/:id/eval-runs', malformed: `/agents/${MALFORMED}/eval-runs`, foreign: `/agents/${foreignIds.agent}/eval-runs` },
      { route: 'GET /agents/:id/eval-runs', malformed: `/agents/${MALFORMED}/eval-runs`, foreign: `/agents/${foreignIds.agent}/eval-runs` },
      { route: 'GET /eval-runs/compare', malformed: `/eval-runs/compare?old=${MALFORMED}&new=${foreignIds.runB}`, foreign: `/eval-runs/compare?old=${foreignIds.runA}&new=${foreignIds.runB}` },
      { route: 'GET /eval-runs/:id', malformed: `/eval-runs/${MALFORMED}`, foreign: `/eval-runs/${foreignIds.runA}` },
      { route: 'GET /eval-dashboard', malformed: null, foreign: null },
    ];

    /**
     * `METHOD /path` of every route of the app that belongs to evals, read from the router itself.
     * `printRoutes` prints a radix tree: a node's text is the rest of its parent's path, so the full path
     * is the concatenation of the fragments on the way down.
     */
    function registeredEvalRoutes(): string[] {
      const out = new Set<string>();
      const stack: string[] = [];
      for (const line of h.app.printRoutes({ commonPrefix: false }).split('\n')) {
        const m = /^((?:│   |    )*)(?:├── |└── )(\S+) \(([^)]+)\)/.exec(line);
        if (!m) continue;
        const depth = m[1]!.length / 4;
        stack.length = depth;
        stack[depth] = m[2]!;
        const path = stack.join('');
        if (!/eval/.test(path)) continue;
        for (const method of m[3]!.split(',').map((x) => x.trim())) {
          if (method !== 'HEAD' && method !== 'OPTIONS') out.add(`${method} ${path}`);
        }
      }
      return [...out].sort();
    }

    it('NFR-07: the table has a row for every eval route the app registers, and no other', () => {
      const registered = registeredEvalRoutes();
      expect(registered.length).toBeGreaterThanOrEqual(13);
      expect(rows().map((r) => r.route).sort()).toEqual(registered);
    });

    it('NFR-07: every route answers 422 for a malformed id and 404 for a real row of another workspace, and changes nothing there', async () => {
      const casesBefore = JSON.stringify(await pg.handle.db.select().from(t.evalCases).where(eq(t.evalCases.id, foreignIds.caseId)));
      const runsBefore = await fx.count('evalRuns');
      const resultsBefore = await fx.count('evalRunResults');
      const seenBefore = h.transport.seen.length;

      const failures: string[] = [];
      for (const row of rows()) {
        const [method, ...rest] = row.route.split(' ');
        void rest;
        const send = (url: string) =>
          method === 'GET' ? h.get(url) : method === 'POST' ? h.post(url, row.body) : method === 'PATCH' ? h.patch(url, row.body) : h.del(url);
        if (row.malformed !== null) {
          const res = await send(row.malformed);
          if (res.status !== 422) failures.push(`${row.route} malformed -> ${res.status}`);
        }
        if (row.foreign !== null) {
          const res = await send(row.foreign);
          if (res.status !== 404) failures.push(`${row.route} foreign -> ${res.status}`);
        }
      }
      expect(failures).toEqual([]);

      // The dashboard takes no id: it must simply not show the other workspace.
      const dashboard = (await h.get('/eval-dashboard')).body;
      expect(dashboard.agents.map((a: { id: string }) => a.id)).not.toContain(foreignIds.agent);
      expect(dashboard.runs.map((r: { id: string }) => r.id)).not.toContain(foreignIds.runA);

      // A foreign id must not even be touched: the foreign case is as it was, no run was started.
      expect(JSON.stringify(await pg.handle.db.select().from(t.evalCases).where(eq(t.evalCases.id, foreignIds.caseId)))).toBe(casesBefore);
      expect(await fx.count('evalRuns')).toBe(runsBefore);
      expect(await fx.count('evalRunResults')).toBe(resultsBefore);
      expect(h.transport.seen).toHaveLength(seenBefore);
    });

    it('NFR-07: a run started on an own agent with the case of another workspace answers 404', async () => {
      const own = await fx.agent();
      await fx.evalCase(ws1, own.id);
      const res = await h.post(`/agents/${own.id}/eval-runs`, { case_id: foreignIds.caseId });
      expect(res.status).toBe(404);
      expect(h.transport.seen).toHaveLength(0);
    });
  });
});
