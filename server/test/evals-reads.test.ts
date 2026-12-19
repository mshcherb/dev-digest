/** Read use cases of the evals module over an in-memory read model: no Docker, no database. */
import { describe, it, expect } from 'vitest';
import { NotFoundError } from '../src/kernel/errors.js';
import { CompareRuns } from '../src/modules/evals/application/compare-runs.js';
import { GetDashboard } from '../src/modules/evals/application/get-dashboard.js';
import type {
  ComparisonSide,
  DashboardAgent,
  EvalReadModel,
  RunDetail,
  RunSummary,
  RunView,
} from '../src/modules/evals/application/ports.js';
import { ListAgentCases } from '../src/modules/evals/application/read-cases.js';
import { GetRun, ListAgentRuns } from '../src/modules/evals/application/read-runs.js';
import type { LatestResult } from '../src/modules/evals/domain/case-status.js';
import { countCases, isPassing } from '../src/modules/evals/domain/case-status.js';
import type { RunStatus } from '../src/modules/evals/domain/run-status.js';
import { FakeAgents, evalCase } from './helpers/evals-fakes.js';

const WS = 'ws-1';
const T = (h: number) => new Date(Date.UTC(2026, 11, 17, h));

class FakeReads implements EvalReadModel {
  cases: ReturnType<typeof evalCase>[] = [];
  latest = new Map<string, LatestResult>();
  runList: RunSummary[] = [];
  sides = new Map<string, ComparisonSide>();
  agents: DashboardAgent[] = [];
  detailViews: RunView[] = [];
  limits: number[] = [];

  async caseList() {
    return this.cases.map(({ diff: _d, prBody: _b, ...rest }) => rest);
  }
  async latestResults() {
    return this.latest;
  }
  private of(agentId: string) {
    return this.runList.filter((r) => r.agentId === agentId).sort((a, b) => b.startedAt.getTime() - a.startedAt.getTime());
  }
  async runs(_w: string, agentId: string, limit: number) {
    this.limits.push(limit);
    return this.of(agentId).slice(0, limit);
  }
  async usableRuns(_w: string, agentId: string, limit: number) {
    this.limits.push(limit);
    return this.of(agentId).filter((r) => r.scope === 'full' && (r.status === 'completed' || r.status === 'completed_with_errors')).slice(0, limit);
  }
  async newestFullRun(_w: string, agentId: string) {
    const r = this.of(agentId).find((x) => x.scope === 'full');
    return r ? { id: r.id, status: r.status } : null;
  }
  async run(_w: string, id: string) {
    return this.runList.find((r) => r.id === id) ?? null;
  }
  async runDetail(_w: string, id: string, view: RunView): Promise<RunDetail | null> {
    this.detailViews.push(view);
    const run = await this.run(WS, id);
    return run ? { run, snapshot: null, cases: [] } : null;
  }
  async comparisonSide(_w: string, id: string) {
    return this.sides.get(id) ?? null;
  }
  async dashboardAgents() {
    return this.agents;
  }
  async latestUsableByAgent() {
    const out = new Map<string, RunSummary>();
    for (const a of this.agents) {
      const r = (await this.usableRuns(WS, a.id, 1))[0];
      if (r) out.set(a.id, r);
    }
    return out;
  }
  async newestFullByAgent() {
    const out = new Map<string, { id: string; status: RunStatus }>();
    for (const a of this.agents) {
      const r = await this.newestFullRun(WS, a.id);
      if (r) out.set(a.id, r);
    }
    return out;
  }
  async recentRuns(_w: string, limit: number) {
    return [...this.runList].sort((a, b) => b.startedAt.getTime() - a.startedAt.getTime()).slice(0, limit);
  }
}

const summary = (id: string, hour: number, over: Partial<RunSummary> = {}): RunSummary => ({
  id,
  agentId: 'agent-1',
  agentName: 'Security agent',
  agentDeleted: false,
  agentVersion: 1,
  fingerprint: 'fp',
  scope: 'full',
  status: 'completed',
  failReason: null,
  provider: 'openai',
  model: 'm',
  strategy: 'single-pass',
  datasetVersion: 'ds',
  caseCount: 1,
  metrics: null,
  done: 1,
  tokensIn: 0,
  tokensOut: 0,
  costUsd: 0,
  costComplete: true,
  durationMs: 1,
  startedAt: T(hour),
  finishedAt: T(hour),
  ...over,
});

const latest = (over: Partial<LatestResult> = {}): LatestResult => ({
  runId: 'r1',
  status: 'scored',
  errorReason: null,
  passed: true,
  expected: 1,
  got: 1,
  contentHash: 'hash-1',
  startedAt: T(1),
  ...over,
});

const side = (run: RunSummary): ComparisonSide => ({
  run,
  config: { provider: 'openai', model: 'm', strategy: 'single-pass', systemPrompt: 'p', skills: [] },
  results: [],
});

function casesHarness() {
  const reads = new FakeReads();
  return { reads, uc: new ListAgentCases({ agents: new FakeAgents(), reads }) };
}

describe('ListAgentCases (AC-66, AC-67, AC-68)', () => {
  it('AC-66: X/Y counts a confirmed passing case, and not a draft, a failed one or an edited one', async () => {
    const { reads, uc } = casesHarness();
    reads.cases = [
      evalCase({ id: 'pass', contentHash: 'h-pass' }),
      evalCase({ id: 'fail', contentHash: 'h-fail' }),
      evalCase({ id: 'edited', contentHash: 'h-new' }),
      evalCase({ id: 'draft', state: 'draft', contentHash: 'h-draft' }),
      evalCase({ id: 'never', contentHash: 'h-never' }),
    ];
    reads.latest = new Map([
      ['pass', latest({ contentHash: 'h-pass' })],
      ['fail', latest({ contentHash: 'h-fail', passed: false })],
      ['edited', latest({ contentHash: 'h-old' })],
      ['draft', latest({ contentHash: 'h-draft' })],
    ]);

    const out = await uc.execute(WS, 'agent-1');

    // four confirmed cases, only the unchanged passing one counts
    expect([out.confirmed, out.passing]).toEqual([4, 1]);
  });

  it('AC-68: an edited case is stale and a renamed one is not', async () => {
    const { reads, uc } = casesHarness();
    // a rename changes no content hash, an edit of the expectations does
    reads.cases = [evalCase({ id: 'renamed', name: 'New name', contentHash: 'h1' }), evalCase({ id: 'edited', contentHash: 'h2-new' })];
    reads.latest = new Map([
      ['renamed', latest({ contentHash: 'h1' })],
      ['edited', latest({ contentHash: 'h2-old' })],
    ]);

    const out = await uc.execute(WS, 'agent-1');

    // only the edited case says "Edited since last result"
    expect(out.cases.map((c) => [c.id, c.latest?.editedSince])).toEqual([
      ['renamed', false],
      ['edited', true],
    ]);
  });

  it('AC-67: a never-run case has no latest result; an error result keeps its reason and counts as not passing', async () => {
    const { reads, uc } = casesHarness();
    reads.cases = [evalCase({ id: 'never', contentHash: 'a' }), evalCase({ id: 'err', contentHash: 'b' })];
    reads.latest = new Map([
      ['err', latest({ status: 'error', errorReason: 'interrupted', passed: null, expected: null, got: null, contentHash: 'b' })],
    ]);

    const out = await uc.execute(WS, 'agent-1');

    // "never run" is a null latest; the error row carries its reason and no expected/got
    expect(out.cases.map((c) => c.latest && [c.latest.status, c.latest.errorReason, c.latest.expected, c.latest.got])).toEqual([
      null,
      ['error', 'interrupted', null, null],
    ]);
    // neither counts as passing
    expect(out.passing).toBe(0);
  });

  it('AC-67: expected and got are passed through for both kinds', async () => {
    const { reads, uc } = casesHarness();
    reads.cases = [evalCase({ id: 'find', contentHash: 'a' }), evalCase({ id: 'clean', kind: 'must_not_flag', contentHash: 'b' })];
    reads.latest = new Map([
      ['find', latest({ contentHash: 'a', expected: 3, got: 2, passed: false })],
      ['clean', latest({ contentHash: 'b', expected: 0, got: 1, passed: false })],
    ]);

    const out = await uc.execute(WS, 'agent-1');

    // must_find: 3 expectations, 2 matched; must_not_flag: 0 expected, 1 violated
    expect(out.cases.map((c) => [c.latest?.expected, c.latest?.got])).toEqual([[3, 2], [0, 1]]);
  });

  it('AC-66: the list rows carry no diff and no PR body', async () => {
    const { reads, uc } = casesHarness();
    reads.cases = [evalCase()];

    const out = await uc.execute(WS, 'agent-1');

    // the frozen diff and the PR body stay out of the list
    expect(Object.keys(out.cases[0]!)).not.toEqual(expect.arrayContaining(['diff']));
    expect('prBody' in out.cases[0]!).toBe(false);
  });

  it('AC-66: an unknown agent is not found', async () => {
    const { uc } = casesHarness();

    // 404 for an agent outside the workspace
    await expect(uc.execute(WS, 'ghost')).rejects.toBeInstanceOf(NotFoundError);
  });

  it('AC-66: a failed latest result is not passing even when confirmed and unchanged', () => {
    // a scored-but-failed or error result never passes
    expect([
      isPassing({ state: 'confirmed', contentHash: 'h' }, latest({ passed: false, contentHash: 'h' })),
      isPassing({ state: 'confirmed', contentHash: 'h' }, latest({ status: 'error', passed: null, contentHash: 'h' })),
      isPassing({ state: 'confirmed', contentHash: 'h' }, null),
    ]).toEqual([false, false, false]);
    // no cases, no counts
    expect(countCases([])).toEqual({ confirmed: 0, passing: 0 });
  });
});

describe('ListAgentRuns (AC-54, AC-65)', () => {
  it('AC-65: a newer single run and a newer failed single run leave the usable list alone and set no newer_full', async () => {
    const reads = new FakeReads();
    reads.runList = [
      summary('full-old', 1),
      summary('single-new', 5, { scope: 'single' }),
      summary('single-failed', 6, { scope: 'single', status: 'failed' }),
    ];

    const out = await new ListAgentRuns({ reads, agents: new FakeAgents({ 'agent-1': 'A' }) }).execute(WS, 'agent-1');

    // the tiles still use the old full run
    expect(out.usable.map((r) => r.id)).toEqual(['full-old']);
    // single runs are never the "newer full run"
    expect(out.newerFull).toBeNull();
  });

  it('AC-65: a newer full run that is running or failed is reported, a completed one is the usable[0]', async () => {
    const make = async (status: RunStatus) => {
      const reads = new FakeReads();
      reads.runList = [summary('old', 1), summary('newer', 4, { status })];
      return new ListAgentRuns({ reads, agents: new FakeAgents({ 'agent-1': 'A' }) }).execute(WS, 'agent-1');
    };

    const running = await make('running');
    const failed = await make('failed');
    const done = await make('completed');

    // running and failed full runs are named, usable[0] stays the old one
    expect([running.newerFull, failed.newerFull, running.usable[0]?.id]).toEqual([
      { id: 'newer', status: 'running' },
      { id: 'newer', status: 'failed' },
      'old',
    ]);
    // a completed newer run is the tile run itself: no note
    expect([done.newerFull, done.usable[0]?.id]).toEqual([null, 'newer']);
  });

  it('AC-54: the list asks for the newest 50 runs and the newest 30 usable ones', async () => {
    const reads = new FakeReads();

    await new ListAgentRuns({ reads, agents: new FakeAgents({ 'agent-1': 'A' }) }).execute(WS, 'agent-1');

    // limits 50 for the history and 30 for the usable trend
    expect(reads.limits.sort((a, b) => a - b)).toEqual([30, 50]);
  });

  it('AC-71: runs of an agent that no longer exists are still listed', async () => {
    const reads = new FakeReads();
    reads.runList = [summary('r', 1, { agentId: 'gone', agentDeleted: true })];

    const out = await new ListAgentRuns({ reads, agents: new FakeAgents({}) }).execute(WS, 'gone');

    // the history of a deleted agent stays readable
    expect(out.runs.map((r) => [r.id, r.agentDeleted])).toEqual([['r', true]]);
  });

  it('NFR-07: an id that is no agent of the workspace and has no runs there is not found', async () => {
    const reads = new FakeReads();

    // 404, as for the case list
    await expect(new ListAgentRuns({ reads, agents: new FakeAgents({}) }).execute(WS, 'ghost')).rejects.toBeInstanceOf(NotFoundError);
  });

  it('NFR-07: an existing agent without runs gets empty lists', async () => {
    const reads = new FakeReads();

    const out = await new ListAgentRuns({ reads, agents: new FakeAgents({ 'agent-1': 'A' }) }).execute(WS, 'agent-1');

    // nothing run yet is not an error
    expect(out).toEqual({ runs: [], usable: [], newerFull: null });
  });

  it('NFR-07: the agent is not looked up when runs exist', async () => {
    const reads = new FakeReads();
    reads.runList = [summary('r', 1)];
    let lookups = 0;
    const agents = { find: async () => (lookups++, null) };

    await new ListAgentRuns({ reads, agents }).execute(WS, 'agent-1');

    // no extra query on the common path
    expect(lookups).toBe(0);
  });
});

describe('GetRun (AC-55)', () => {
  it('AC-55: the view is passed to the read model, and a missing run is not found', async () => {
    const reads = new FakeReads();
    reads.runList = [summary('r', 1)];
    const uc = new GetRun({ reads });

    await uc.execute(WS, 'r', 'progress');
    await uc.execute(WS, 'r');

    // progress as asked, full by default
    expect(reads.detailViews).toEqual(['progress', 'full']);
    // an unknown run is a 404
    await expect(uc.execute(WS, 'nope')).rejects.toBeInstanceOf(NotFoundError);
  });
});

describe('CompareRuns (AC-56, AC-63)', () => {
  function harness(runs: RunSummary[]) {
    const reads = new FakeReads();
    reads.runList = runs;
    for (const r of runs) reads.sides.set(r.id, side(r));
    // no agent is found: promote says agent_deleted; these tests are about the runs
    return new CompareRuns({ reads, snapshots: { read: async () => null } });
  }

  it('AC-63: runs of different agents are not comparable', async () => {
    const uc = harness([summary('a', 1), summary('b', 2, { agentId: 'agent-2' })]);

    // different agents
    await expect(uc.execute(WS, 'a', 'b')).rejects.toMatchObject({ code: 'eval_run_not_comparable' });
  });

  it('AC-63: a running, a failed and a single run are not comparable', async () => {
    const uc = harness([
      summary('ok', 1),
      summary('running', 2, { status: 'running' }),
      summary('failed', 3, { status: 'failed' }),
      summary('single', 4, { scope: 'single' }),
    ]);

    const codes: unknown[] = [];
    for (const other of ['running', 'failed', 'single']) {
      codes.push(await uc.execute(WS, 'ok', other).catch((e: { code: string }) => e.code));
    }

    // none of the three is usable
    expect(codes).toEqual(['eval_run_not_comparable', 'eval_run_not_comparable', 'eval_run_not_comparable']);
  });

  it('AC-63: the same run twice is not comparable', async () => {
    const uc = harness([summary('a', 1)]);

    // a run against itself
    await expect(uc.execute(WS, 'a', 'a')).rejects.toMatchObject({ code: 'eval_run_not_comparable' });
  });

  it('AC-63: a missing run is a 404 before any comparability check', async () => {
    const uc = harness([summary('a', 1)]);

    // 404 wins even when the other run would be the same one
    await expect(uc.execute(WS, 'a', 'missing')).rejects.toBeInstanceOf(NotFoundError);
    await expect(uc.execute(WS, 'missing', 'missing')).rejects.toBeInstanceOf(NotFoundError);
  });

  it('AC-56: the earlier run is old whatever the order of the ids, and both summaries come with the comparison', async () => {
    const uc = harness([summary('early', 1), summary('late', 2)]);

    const a = await uc.execute(WS, 'late', 'early');

    // old is the earlier start
    expect([a.old.id, a.new.id, a.oldId, a.newId]).toEqual(['early', 'late', 'early', 'late']);
  });
});

describe('GetDashboard (AC-71, AC-72)', () => {
  it('AC-72: every agent is listed with its latest usable run or null, and a newer failed full run is separate', async () => {
    const reads = new FakeReads();
    reads.agents = [
      { id: 'agent-1', name: 'A', provider: 'openai', model: 'm' },
      { id: 'agent-2', name: 'B', provider: 'openai', model: 'm' },
      { id: 'agent-3', name: 'C', provider: 'openai', model: 'm' },
    ];
    reads.runList = [
      summary('a-ok', 1),
      summary('a-failed', 3, { status: 'failed' }),
      summary('b-ok', 2, { agentId: 'agent-2' }),
      summary('gone', 4, { agentId: 'deleted', agentDeleted: true }),
    ];

    const out = await new GetDashboard({ reads }).execute(WS);

    // agent 1 keeps its usable run and shows the failed one apart; agent 2 is clean; agent 3 never ran
    expect(out.agents.map((a) => [a.id, a.latest?.id ?? null, a.newerFull?.id ?? null])).toEqual([
      ['agent-1', 'a-ok', 'a-failed'],
      ['agent-2', 'b-ok', null],
      ['agent-3', null, null],
    ]);
    // the run list holds every agent's runs, the deleted agent's too, newest first
    expect(out.runs.map((r) => r.id)).toEqual(['gone', 'a-failed', 'b-ok', 'a-ok']);
  });
});
