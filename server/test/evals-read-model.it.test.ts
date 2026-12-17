/**
 * `DrizzleEvalReadModel` against a real Postgres (testcontainers): workspace isolation, list limits,
 * latest result per case, deleted agents, and the columns the list queries never select.
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { and, eq } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/postgres-js';
import { startPg, dockerAvailable, type PgFixture } from './helpers/pg.js';
import * as t from '../src/db/schema.js';
import { schema } from '../src/db/schema.js';
import { seed } from '../src/db/seed.js';
import { DrizzleEvalCaseRepository } from '../src/modules/evals/infrastructure/drizzle-eval-case.repository.js';
import { DrizzleEvalRunRepository } from '../src/modules/evals/infrastructure/drizzle-eval-run.repository.js';
import { DrizzleEvalReadModel } from '../src/modules/evals/infrastructure/drizzle-eval.read-model.js';
import type { CaseResultWrite, NewEvalRun } from '../src/modules/evals/application/ports.js';
import { ListAgentCases } from '../src/modules/evals/application/read-cases.js';
import { CompareRuns } from '../src/modules/evals/application/compare-runs.js';
import { NotFoundError } from '../src/kernel/errors.js';
import { ListAgentRuns } from '../src/modules/evals/application/read-runs.js';
import { aggregate, type CaseOutcome } from '../src/modules/evals/domain/metrics.js';
import { finalStatus, nullMetrics } from '../src/modules/evals/domain/run-status.js';
import { scoreCase } from '../src/modules/evals/domain/scoring.js';
import type { CaseKind } from '../src/modules/evals/domain/types.js';
import type { EvalCase } from '../src/modules/evals/domain/case.js';
import { FakeAgents } from './helpers/evals-fakes.js';

const d = (await dockerAvailable()) ? describe : describe.skip;

const BASE = Date.UTC(2026, 11, 1);
/** Minute `n` after a fixed start, so run order is explicit. */
const at = (n: number) => new Date(BASE + n * 60_000);
const SENTINEL = 'SENTINEL-READ-7c1d';
const exp = { file: 'src/a.ts', startLine: 1, endLine: 2, severity: null, category: null, title: null };

const finding = () => ({
  file: 'src/a.ts',
  startLine: 1,
  endLine: 2,
  severity: 'warning',
  category: 'bug',
  title: 'T',
  rationale: 'R',
  suggestion: null,
  confidence: 0.9,
});

/** A scored result: `hit` = the model reported a finding on the expected lines. */
function scored(caseId: string, kind: CaseKind, hit: boolean, costUsd: number | null = 0.01): CaseResultWrite {
  const kept = hit ? [finding()] : [];
  const score = scoreCase(kind, [exp], { kept, dropped: [] });
  return {
    caseId,
    status: 'scored',
    errorReason: null,
    score,
    kept: kept.map((f, i) => ({ ...f, label: score.labels[i]!.label, expectationIndex: score.labels[i]!.expectationIndex })),
    dropped: [],
    durationMs: 10,
    tokensIn: 100,
    tokensOut: 20,
    costUsd,
  };
}
const errored = (caseId: string): CaseResultWrite => ({
  caseId,
  status: 'error',
  errorReason: 'provider_error',
  score: null,
  kept: [],
  dropped: [],
  durationMs: 5,
  tokensIn: 0,
  tokensOut: 0,
  costUsd: null,
});

d('DrizzleEvalReadModel', () => {
  let pg: PgFixture;
  let db: PgFixture['handle']['db'];
  let ws1: string;
  let ws2: string;
  let cases: DrizzleEvalCaseRepository;
  let runs: DrizzleEvalRunRepository;
  let reads: DrizzleEvalReadModel;
  let seq = 0;
  const uniq = (p: string) => `${p}-${++seq}`;

  async function mkAgent(workspaceId = ws1) {
    const name = uniq('agent');
    const [a] = await db
      .insert(t.agents)
      .values({ workspaceId, name, provider: 'openai', model: 'm1', systemPrompt: 'sys ' + name, strategy: 'single-pass' })
      .returning();
    return a!;
  }

  async function mkCase(agentId: string, kind: CaseKind = 'must_find', over: Partial<{ state: 'draft' | 'confirmed'; hash: string; workspaceId: string }> = {}): Promise<EvalCase> {
    const created = await cases.insert(over.workspaceId ?? ws1, {
      agentId,
      name: uniq('case'),
      kind,
      state: over.state ?? 'confirmed',
      note: null,
      prNumber: 7,
      prTitle: 'PR title',
      prAuthor: 'ann',
      prBody: SENTINEL + '-body',
      diff: `diff --git a/src/a.ts b/src/a.ts\n--- a/src/a.ts\n+++ b/src/a.ts\n@@ -1,2 +1,2 @@\n ctx\n-old\n+${SENTINEL}`,
      expectations: [exp],
      provenance: null,
      contentHash: over.hash ?? uniq('hash'),
      // distinct creation times: the list is ordered by them
      createdAt: new Date(BASE + ++seq * 1000),
      updatedAt: at(0),
    });
    return created;
  }

  /** Creates a run over `cs`, stores `writes`, and ends it the way the runner would. */
  async function execRun(
    agent: { id: string; name?: string },
    cs: EvalCase[],
    writes: CaseResultWrite[],
    o: { minute: number; scope?: 'full' | 'single'; workspaceId?: string; systemPrompt?: string; skills?: NewEvalRun['skills']; dataset?: string; fingerprint?: string; end?: boolean },
  ): Promise<string> {
    const workspaceId = o.workspaceId ?? ws1;
    const runId = await runs.create(
      workspaceId,
      {
        agentId: agent.id,
        agentName: agent.name ?? 'Agent',
        agentVersion: 2,
        scope: o.scope ?? 'full',
        provider: 'openai',
        model: 'model-x',
        strategy: 'single-pass',
        systemPrompt: o.systemPrompt ?? 'system prompt',
        skills: o.skills ?? [],
        fingerprint: o.fingerprint ?? 'fp',
        datasetVersion: o.dataset ?? 'ds',
        caseCount: cs.length,
        startedAt: at(o.minute),
      },
      cs.map((c, i) => ({
        caseId: c.id,
        position: i,
        name: c.name,
        kind: c.kind,
        contentHash: c.contentHash,
        prNumber: 7,
        prTitle: 'PR title',
        prAuthor: 'ann',
        prBody: SENTINEL + '-body',
        diff: c.diff,
        expectations: c.expectations,
      })),
    );
    for (const w of writes) await runs.saveResult(workspaceId, runId, w);
    if (o.end === false) return runId;
    const outcomes: CaseOutcome[] = writes.map((w) => ({
      kind: cs.find((c) => c.id === w.caseId)!.kind,
      status: w.status,
      score: w.score,
      tokensIn: w.tokensIn,
      tokensOut: w.tokensOut,
      costUsd: w.costUsd,
    }));
    const end = finalStatus(outcomes);
    const agg = aggregate(outcomes);
    await runs.finish(workspaceId, runId, {
      status: end.status,
      failReason: end.failReason,
      metrics: end.status === 'failed' ? nullMetrics(outcomes) : agg,
      tokensIn: agg.tokensIn,
      tokensOut: agg.tokensOut,
      costUsd: agg.costUsd,
      costComplete: agg.costComplete,
      durationMs: 1000,
      finishedAt: at(o.minute + 1),
    });
    return runId;
  }

  /** A completed full run of one fresh case, for tests that only need rows to list. */
  async function quickRun(agentId: string, minute: number, status: 'completed' | 'failed' = 'completed', scope: 'full' | 'single' = 'full') {
    const [r] = await db
      .insert(t.evalRuns)
      .values({
        workspaceId: ws1,
        agentId,
        agentName: 'Agent',
        agentVersion: 1,
        scope,
        status,
        failReason: status === 'failed' ? 'no_case_scored' : null,
        provider: 'openai',
        model: 'm',
        strategy: 'single-pass',
        systemPrompt: 'p',
        skills: [],
        fingerprint: 'fp',
        datasetVersion: 'ds',
        caseCount: 1,
        startedAt: at(minute),
        finishedAt: at(minute),
      })
      .returning({ id: t.evalRuns.id });
    return r!.id;
  }

  /** An `AgentReader` over the agents table of the test database. */
  const agentReader = () => ({
    find: async (workspaceId: string, agentId: string) => {
      const [a] = await db.select({ id: t.agents.id, name: t.agents.name }).from(t.agents).where(and(eq(t.agents.id, agentId), eq(t.agents.workspaceId, workspaceId)));
      return a ?? null;
    },
  });

  beforeAll(async () => {
    pg = await startPg();
    db = pg.handle.db;
    ws1 = (await seed(db)).workspaceId;
    const [w2] = await db.insert(t.workspaces).values({ name: 'Other' }).returning();
    ws2 = w2!.id;
    cases = new DrizzleEvalCaseRepository(db);
    runs = new DrizzleEvalRunRepository(db);
    reads = new DrizzleEvalReadModel(db);
  }, 180_000);

  afterAll(async () => {
    await pg?.stop();
  });

  it('AC-54: a run row lists its metrics, version, dataset, cost and the number of finished cases', async () => {
    const agent = await mkAgent();
    const [c1, c2] = [await mkCase(agent.id), await mkCase(agent.id)];
    const id = await execRun(agent, [c1!, c2!], [scored(c1!.id, 'must_find', true, 0.25), scored(c2!.id, 'must_find', false, 0.25)], { minute: 1, dataset: 'ds-x' });

    const [row] = await reads.runs(ws1, agent.id, 50);

    // the stored run, with the metrics of one hit in two cases and the summed cost
    expect(row).toMatchObject({
      id,
      agentId: agent.id,
      agentDeleted: false,
      agentVersion: 2,
      scope: 'full',
      status: 'completed',
      datasetVersion: 'ds-x',
      caseCount: 2,
      done: 2,
      costUsd: 0.5,
      costComplete: true,
      startedAt: at(1),
      metrics: { recall: 0.5, precision: 1, grounding: 1, passed: 1, scored: 2, errors: 0, total: 2 },
    });
  });

  it('AC-54: a running run has null metrics and counts only the finished cases as done', async () => {
    const agent = await mkAgent();
    const [c1, c2] = [await mkCase(agent.id), await mkCase(agent.id)];
    const id = await execRun(agent, [c1!, c2!], [scored(c1!.id, 'must_find', true)], { minute: 1, end: false });
    try {
      const run = await reads.run(ws1, id);

      // metrics are unknown while running; one of two cases is done
      expect([run?.status, run?.metrics, run?.done, run?.caseCount]).toEqual(['running', null, 1, 2]);
    } finally {
      await runs.closeInterrupted(at(5));
    }
  });

  it('AC-54: the newest 50 runs come newest first, and the newest 30 usable runs skip failed and single ones', async () => {
    const agent = await mkAgent();
    const usableIds: string[] = [];
    const allIds: string[] = [];
    // 60 runs: every third is failed, every fifth of the rest is single; the rest are usable
    for (let i = 0; i < 60; i++) {
      const status = i % 3 === 0 ? 'failed' : 'completed';
      const scope = status === 'completed' && i % 5 === 0 ? 'single' : 'full';
      const id = await quickRun(agent.id, i, status, scope);
      allIds.push(id);
      if (status === 'completed' && scope === 'full') usableIds.push(id);
    }

    const list = await reads.runs(ws1, agent.id, 50);
    const usable = await reads.usableRuns(ws1, agent.id, 30);

    // the 50 newest of 60, newest first
    expect(list.map((r) => r.id)).toEqual(allIds.slice(10).reverse());
    // the 30 newest usable ones
    expect(usable.map((r) => r.id)).toEqual(usableIds.slice(-30).reverse());
  });

  it('AC-65: the newest full run is reported whatever its status; single runs are ignored', async () => {
    const agent = await mkAgent();
    await quickRun(agent.id, 1, 'completed');
    const failedFull = await quickRun(agent.id, 2, 'failed');
    await quickRun(agent.id, 3, 'completed', 'single');

    const newest = await reads.newestFullRun(ws1, agent.id);
    const list = await new ListAgentRuns({ reads, agents: agentReader() }).execute(ws1, agent.id);

    // the newer single run does not count; the failed full run is the newest full one
    expect(newest).toEqual({ id: failedFull, status: 'failed' });
    // usable[0] stays the older completed run and newer_full names the failed one
    expect([list.usable.length, list.newerFull]).toEqual([1, { id: failedFull, status: 'failed' }]);
  });

  it('AC-65: newer_full is empty when the newest full run is usable', async () => {
    const agent = await mkAgent();
    await quickRun(agent.id, 1, 'failed');
    await quickRun(agent.id, 2, 'completed');

    const list = await new ListAgentRuns({ reads, agents: agentReader() }).execute(ws1, agent.id);

    // the newest full run is the tile run itself
    expect(list.newerFull).toBeNull();
  });

  it('AC-67: latest result per case ignores a running run and includes a single run and an interrupted one', async () => {
    const agent = await mkAgent();
    const [a, b, c] = [await mkCase(agent.id), await mkCase(agent.id), await mkCase(agent.id, 'must_not_flag')];
    // run 1 (full): a passes, b fails
    const r1 = await execRun(agent, [a!, b!, c!], [scored(a!.id, 'must_find', true), scored(b!.id, 'must_find', false), scored(c!.id, 'must_not_flag', false)], { minute: 1 });
    // run 2 (single, b only): b passes
    const r2 = await execRun(agent, [b!], [scored(b!.id, 'must_find', true)], { minute: 2, scope: 'single' });
    // run 3 (full, interrupted): a scored (a violation-free miss), b and c never finished
    const r3 = await execRun(agent, [a!, b!, c!], [scored(a!.id, 'must_find', false)], { minute: 3, end: false });
    await runs.closeInterrupted(at(4));
    // run 4 (running): scored a pass for c, still running
    const r4 = await execRun(agent, [c!], [scored(c!.id, 'must_not_flag', true)], { minute: 5, end: false });
    try {
      const latest = await reads.latestResults(ws1, agent.id);

      // a: the interrupted run's score (a miss, run 3); b: the interrupted run left it `error` / `interrupted`, newest of all;
      // c: the running run 4 is ignored and the interrupted run 3 closed it as error, which is newer than run 1
      expect(
        [a!, b!, c!].map((x) => {
          const l = latest.get(x.id)!;
          return [l.runId, l.status, l.errorReason, l.passed];
        }),
      ).toEqual([
        [r3, 'scored', null, false],
        [r3, 'error', 'interrupted', null],
        [r3, 'error', 'interrupted', null],
      ]);
      // earlier runs are not what the list shows any more
      expect([r1, r2, r4].includes(latest.get(a!.id)!.runId)).toBe(false);
    } finally {
      await runs.closeInterrupted(at(9));
    }
  });

  it('AC-67: a single run is the latest result when it is the newest, and a running run is skipped', async () => {
    const agent = await mkAgent();
    const [a, b] = [await mkCase(agent.id), await mkCase(agent.id, 'must_not_flag')];
    await execRun(agent, [a!, b!], [scored(a!.id, 'must_find', false), scored(b!.id, 'must_not_flag', false)], { minute: 1 });
    const single = await execRun(agent, [a!], [scored(a!.id, 'must_find', true)], { minute: 2, scope: 'single' });
    // a running run with a stored pass for b
    await execRun(agent, [b!], [scored(b!.id, 'must_not_flag', true)], { minute: 3, end: false });
    try {
      const latest = await reads.latestResults(ws1, agent.id);

      // a: the newer single run; b: the full run 1 (the running run does not count)
      expect([latest.get(a!.id)!.runId === single, latest.get(a!.id)!.passed, latest.get(b!.id)!.passed, latest.get(b!.id)!.startedAt]).toEqual([true, true, true, at(1)]);
    } finally {
      await runs.closeInterrupted(at(9));
    }
  });

  it('AC-67: a result still pending in a closed run is not a result', async () => {
    const agent = await mkAgent();
    const a = await mkCase(agent.id);
    const older = await execRun(agent, [a!], [scored(a!.id, 'must_find', true)], { minute: 1 });
    const newer = await execRun(agent, [a!], [scored(a!.id, 'must_find', false)], { minute: 2 });
    // damaged data: the newer run's result went back to pending
    await db.update(t.evalRunResults).set({ status: 'pending', passed: null }).where(eq(t.evalRunResults.runId, newer));

    const latest = await reads.latestResults(ws1, agent.id);

    // the pending row is skipped, so the older scored result is the latest
    expect(latest.get(a!.id)?.runId).toBe(older);
  });

  it('AC-67: expected and got hold the expectations and matches for must_find, and 0 and the violations for must_not_flag', async () => {
    const agent = await mkAgent();
    const [f, g] = [await mkCase(agent.id, 'must_find'), await mkCase(agent.id, 'must_not_flag')];
    await execRun(agent, [f!, g!], [scored(f!.id, 'must_find', true), scored(g!.id, 'must_not_flag', true)], { minute: 1 });

    const latest = await reads.latestResults(ws1, agent.id);

    // must_find: 1 expectation, 1 matched; must_not_flag: 0 expected, 1 violated
    expect([[latest.get(f!.id)!.expected, latest.get(f!.id)!.got], [latest.get(g!.id)!.expected, latest.get(g!.id)!.got]]).toEqual([[1, 1], [0, 1]]);
  });

  it('AC-66: the case list with latest results gives X/Y passing and marks an edited case', async () => {
    const agent = await mkAgent();
    const [pass, edited, draft] = [await mkCase(agent.id), await mkCase(agent.id), await mkCase(agent.id, 'must_find', { state: 'draft' })];
    await execRun(agent, [pass!, edited!], [scored(pass!.id, 'must_find', true), scored(edited!.id, 'must_find', true)], { minute: 1 });
    // the case content changes after the run
    await db.update(t.evalCases).set({ contentHash: 'changed' }).where(eq(t.evalCases.id, edited!.id));

    const list = await new ListAgentCases({ agents: new FakeAgents({ [agent.id]: 'A' }), reads }).execute(ws1, agent.id);

    // two confirmed cases, one passing (the edited one is stale); the draft has no result
    expect([list.confirmed, list.passing]).toEqual([2, 1]);
    // the edited case says so, the others do not
    expect(list.cases.map((c) => [c.id, c.latest?.editedSince ?? null])).toEqual([
      [pass!.id, false],
      [edited!.id, true],
      [draft!.id, null],
    ]);
  });

  it('AC-54: every read is scoped by workspace', async () => {
    const agent = await mkAgent();
    const c = await mkCase(agent.id);
    const id = await execRun(agent, [c!], [scored(c!.id, 'must_find', true)], { minute: 1 });
    const other = await mkAgent(ws2);
    const otherCase = await mkCase(other.id, 'must_find', { workspaceId: ws2 });
    const otherRun = await execRun(other, [otherCase!], [scored(otherCase!.id, 'must_find', true)], { minute: 2, workspaceId: ws2 });

    // another workspace sees none of the first one's runs, cases or results, under the same ids
    expect([
      await reads.runs(ws2, agent.id, 50),
      await reads.usableRuns(ws2, agent.id, 30),
      await reads.newestFullRun(ws2, agent.id),
      await reads.run(ws2, id),
      await reads.runDetail(ws2, id, 'full'),
      await reads.comparisonSide(ws2, id),
      await reads.caseList(ws2, agent.id),
      [...(await reads.latestResults(ws2, agent.id)).keys()],
    ]).toEqual([[], [], null, null, null, null, [], []]);
    // and the dashboard of each workspace holds only its own agents and runs
    const dash1 = await reads.recentRuns(ws1, 500);
    const dash2 = await reads.recentRuns(ws2, 500);
    expect([dash1.some((r) => r.id === otherRun), dash2.map((r) => r.id), (await reads.dashboardAgents(ws2)).map((a) => a.id)]).toEqual([false, [otherRun], [other.id]]);
    // the case of the first workspace read through the second workspace's agent id finds nothing either
    expect(await reads.latestResults(ws1, other.id)).toEqual(new Map());
  });

  it('AC-71: a run of a deleted agent is listed on the dashboard, marked deleted, and its detail is readable', async () => {
    const agent = await mkAgent();
    const c = await mkCase(agent.id);
    const id = await execRun(agent, [c!], [scored(c!.id, 'must_find', true)], { minute: 1, systemPrompt: 'prompt of the deleted agent' });
    await db.delete(t.agents).where(eq(t.agents.id, agent.id));

    const recent = (await reads.recentRuns(ws1, 500)).find((r) => r.id === id);
    const detail = await reads.runDetail(ws1, id, 'full');

    // the run outlives the agent and says so
    expect([recent?.agentDeleted, recent?.agentId]).toEqual([true, agent.id]);
    // its snapshot and its case copy are still there although the case itself was deleted with the agent
    expect([detail?.snapshot?.systemPrompt, detail?.cases.map((x) => x.caseId)]).toEqual(['prompt of the deleted agent', [c!.id]]);
    // the agent is gone from the agent list
    expect((await reads.dashboardAgents(ws1)).some((a) => a.id === agent.id)).toBe(false);
    // and the per-agent history still works
    expect((await reads.runs(ws1, agent.id, 50)).map((r) => r.id)).toEqual([id]);
  });

  it('NFR-07: an agent of another workspace that has runs there is not found here, and a deleted agent with runs here is readable', async () => {
    const foreign = await mkAgent(ws2);
    const foreignCase = await mkCase(foreign.id, 'must_find', { workspaceId: ws2 });
    await execRun(foreign, [foreignCase!], [scored(foreignCase!.id, 'must_find', true)], { minute: 1, workspaceId: ws2 });
    const mine = await mkAgent();
    const myCase = await mkCase(mine.id);
    const id = await execRun(mine, [myCase!], [scored(myCase!.id, 'must_find', true)], { minute: 1 });
    await db.delete(t.agents).where(eq(t.agents.id, mine.id));
    const uc = new ListAgentRuns({ reads, agents: agentReader() });

    // the foreign agent has runs, but not in this workspace, and is no agent here: 404
    await expect(uc.execute(ws1, foreign.id)).rejects.toBeInstanceOf(NotFoundError);
    // the deleted agent's stored runs stay readable (AC-71)
    expect((await uc.execute(ws1, mine.id)).runs.map((r) => r.id)).toEqual([id]);
    // an existing agent with no runs gets empty lists
    expect(await uc.execute(ws1, (await mkAgent()).id)).toEqual({ runs: [], usable: [], newerFull: null });
  });

  it('AC-71: the dashboard picks each agent\'s latest usable run and newest full run', async () => {
    const agent = await mkAgent();
    const ok = await quickRun(agent.id, 1, 'completed');
    await quickRun(agent.id, 2, 'completed');
    const failed = await quickRun(agent.id, 3, 'failed');
    const newestUsable = (await reads.usableRuns(ws1, agent.id, 1))[0]!.id;

    const latest = await reads.latestUsableByAgent(ws1);
    const newest = await reads.newestFullByAgent(ws1);

    // the usable run of minute 2, not the first one and not the failed one
    expect([latest.get(agent.id)!.id === newestUsable, latest.get(agent.id)!.id === ok]).toEqual([true, false]);
    // the failed full run is the newest one
    expect(newest.get(agent.id)).toEqual({ id: failed, status: 'failed' });
  });

  it('AC-55: the full detail holds the frozen input, snapshot and outcomes; progress holds neither diff, PR nor snapshot', async () => {
    const agent = await mkAgent();
    const c = await mkCase(agent.id);
    const id = await execRun(agent, [c!], [scored(c!.id, 'must_find', true)], {
      minute: 1,
      systemPrompt: 'prompt text',
      skills: [{ id: 's1', name: 'Skill', version: 1, order: 0, text: 'skill text' }],
    });

    const full = await reads.runDetail(ws1, id, 'full');
    const progress = await reads.runDetail(ws1, id, 'progress');

    // full: PR and diff are there, the snapshot has the prompt and the skill, the expectation has its outcome
    expect([full?.cases[0]?.pr?.body, full?.cases[0]?.diff?.includes(SENTINEL), full?.snapshot, full?.cases[0]?.expectations[0]?.outcome]).toEqual([
      SENTINEL + '-body',
      true,
      { systemPrompt: 'prompt text', skills: [{ id: 's1', name: 'Skill', version: 1, order: 0, text: 'skill text' }] },
      'matched',
    ]);
    // progress: same cases and results, but pr, diff and snapshot are null
    expect([progress?.snapshot, progress?.cases[0]?.pr, progress?.cases[0]?.diff, progress?.cases[0]?.status, progress?.cases[0]?.kept.length, progress?.run.id]).toEqual([null, null, null, 'scored', 1, id]);
  });

  it('AC-57: the comparison side counts findings in SQL and carries the stored configuration, never finding text', async () => {
    const agent = await mkAgent();
    const [a, b] = [await mkCase(agent.id), await mkCase(agent.id)];
    const id = await execRun(agent, [a!, b!], [scored(a!.id, 'must_find', true), errored(b!.id)], {
      minute: 1,
      systemPrompt: 'the prompt',
      skills: [{ id: 's1', name: 'Skill', version: 1, order: 0, text: 'skill text' }],
    });

    const side = await reads.comparisonSide(ws1, id);

    // configuration as stored
    expect(side?.config).toEqual({ provider: 'openai', model: 'model-x', strategy: 'single-pass', systemPrompt: 'the prompt', skills: [{ id: 's1', name: 'Skill', text: 'skill text' }] });
    // one scored case with its kept count, one error without a score
    expect(side?.results.map((r) => [r.caseId === a!.id, r.status, r.score?.keptCount ?? null, r.score?.matched ?? null, r.score?.passed ?? null])).toEqual([
      [true, 'scored', 1, 1, true],
      [false, 'error', null, null, null],
    ]);
  });

  it('AC-56: CompareRuns over the database compares the shared cases and orders by start', async () => {
    const agent = await mkAgent();
    const [a, b] = [await mkCase(agent.id), await mkCase(agent.id)];
    const first = await execRun(agent, [a!, b!], [scored(a!.id, 'must_find', false), scored(b!.id, 'must_find', true)], { minute: 1, fingerprint: 'fp1' });
    const second = await execRun(agent, [a!, b!], [scored(a!.id, 'must_find', true), scored(b!.id, 'must_find', true)], { minute: 2, fingerprint: 'fp2' });

    const cmp = await new CompareRuns({ reads, snapshots: { read: async () => null } }).execute(ws1, second, first);

    // old is the earlier run; recall goes from 1/2 to 2/2 on the two shared cases; the configurations differ
    expect([cmp.old.id, cmp.new.id, cmp.sharedCases, cmp.shared.recall, cmp.sameConfiguration]).toEqual([first, second, 2, { old: 0.5, new: 1, delta: 0.5, reason: null }, false]);
  });

  describe('which columns are read', () => {
    const FORBIDDEN = /"diff"|"system_prompt"|"pr_body"|"eval_runs"\."skills"|"skills"\./;
    let logged: string[];
    let spy: DrizzleEvalReadModel;

    beforeAll(() => {
      logged = [];
      const logDb = drizzle(pg.handle.sql, { schema, logger: { logQuery: (q) => void logged.push(q) } });
      spy = new DrizzleEvalReadModel(logDb as never);
    });

    it('AC-54: the list queries never select a diff, a system prompt, a PR body or skill texts', async () => {
      const agent = await mkAgent();
      const c = await mkCase(agent.id);
      await execRun(agent, [c!], [scored(c!.id, 'must_find', true)], { minute: 1, systemPrompt: 'p', skills: [{ id: 's', name: 'S', version: 1, order: 0, text: 'x' }] });
      logged.length = 0;

      await spy.caseList(ws1, agent.id);
      await spy.latestResults(ws1, agent.id);
      await spy.runs(ws1, agent.id, 50);
      await spy.usableRuns(ws1, agent.id, 30);
      await spy.newestFullRun(ws1, agent.id);
      await spy.dashboardAgents(ws1);
      await spy.latestUsableByAgent(ws1);
      await spy.newestFullByAgent(ws1);
      await spy.recentRuns(ws1, 50);

      // the queries ran, and none of them names a heavy column
      expect(logged.length).toBeGreaterThanOrEqual(9);
      expect(logged.filter((q) => FORBIDDEN.test(q))).toEqual([]);
    });

    it('AC-48: the progress view does not read the diff, the PR, the prompt or the skills from the database', async () => {
      const agent = await mkAgent();
      const c = await mkCase(agent.id);
      const id = await execRun(agent, [c!], [scored(c!.id, 'must_find', true)], { minute: 1 });
      logged.length = 0;

      await spy.runDetail(ws1, id, 'progress');

      // the run and its results were read, with no heavy column
      expect(logged.length).toBeGreaterThanOrEqual(2);
      expect(logged.filter((q) => FORBIDDEN.test(q) || /"pr_title"|"pr_author"/.test(q))).toEqual([]);
    });

    it('AC-48: the checker can fail: the full view does select the diff and the prompt', async () => {
      const agent = await mkAgent();
      const c = await mkCase(agent.id);
      const id = await execRun(agent, [c!], [scored(c!.id, 'must_find', true)], { minute: 1 });
      logged.length = 0;

      await spy.runDetail(ws1, id, 'full');

      // the same pattern matches here, so the two tests above prove something
      expect(logged.filter((q) => FORBIDDEN.test(q)).length).toBeGreaterThanOrEqual(2);
    });

    it('AC-57: the comparison side reads the prompt and skills but no diff and no finding text', async () => {
      const agent = await mkAgent();
      const c = await mkCase(agent.id);
      const id = await execRun(agent, [c!], [scored(c!.id, 'must_find', true)], { minute: 1 });
      logged.length = 0;

      await spy.comparisonSide(ws1, id);

      // a diff or an expectation text is never needed to compare
      expect(logged.filter((q) => /"diff"|"pr_body"|"rationale"/.test(q))).toEqual([]);
    });
  });
});
