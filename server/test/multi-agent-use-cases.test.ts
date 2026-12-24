import { describe, it, expect, beforeEach } from 'vitest';
import { NotFoundError } from '../src/kernel/errors.js';
import { GetMultiAgentRun } from '../src/modules/reviews/application/get-multi-agent-run.js';
import { GetLatestMultiAgentRun } from '../src/modules/reviews/application/get-latest-multi-agent-run.js';
import { GetRunEstimates } from '../src/modules/reviews/application/get-run-estimates.js';
import { InMemoryRunStartTracker } from '../src/modules/reviews/infrastructure/in-memory-run-start.tracker.js';
import type {
  EstimateRunRecord,
  MultiAgentRunHeader,
  MultiAgentRunReader,
  MultiAgentRunRecord,
} from '../src/modules/reviews/application/ports.js';

const WS = 'ws-1';
const MULTI = '11111111-1111-4111-8111-111111111111';
const NOW = new Date('2026-01-15T12:00:00Z');
const RAN_AT = new Date('2026-01-15T11:59:00Z');
const clock = { now: () => NOW };

const run = (n: number, over: Partial<MultiAgentRunRecord> = {}): MultiAgentRunRecord => ({
  runId: `run-${n}`,
  agentId: `agent-${n}`,
  snapshotName: `Agent ${n}`,
  currentName: `Agent ${n}`,
  agentVersion: 1,
  status: 'done',
  error: null,
  durationMs: 1_000 * (n + 1),
  tokensIn: 10,
  tokensOut: 5,
  costUsd: 0.1,
  provider: 'openai',
  model: 'm',
  source: 'local',
  verdict: 'approve',
  score: 80,
  summary: 'ok',
  findings: [],
  ...over,
});

const finding = (id: string, over: Partial<MultiAgentRunRecord['findings'][number]> = {}) => ({
  id,
  severity: 'WARNING' as const,
  category: 'bug',
  title: `title ${id}`,
  file: 'a.ts',
  startLine: 10,
  endLine: 12,
  confidence: 0.5,
  rationale: 'r',
  suggestion: null,
  kind: 'finding',
  acceptedAt: null,
  dismissedAt: null,
  ...over,
});

class FakeReader implements MultiAgentRunReader {
  record: MultiAgentRunHeader | null = null;
  gets: string[] = [];
  async get(workspaceId: string, id: string) {
    this.gets.push(`${workspaceId}:${id}`);
    return workspaceId === WS && this.record?.id === id ? this.record : null;
  }
  async latest(workspaceId: string) {
    return workspaceId === WS && this.record
      ? { id: this.record.id, prId: this.record.prId, prNumber: this.record.prNumber }
      : null;
  }
}

describe('GetMultiAgentRun', () => {
  let reader: FakeReader;
  let tracker: InMemoryRunStartTracker;
  let useCase: GetMultiAgentRun;
  const setRuns = (runs: MultiAgentRunRecord[], finishedAt: Date | null = null) => {
    reader.record = { id: MULTI, prId: 'pr-1', prNumber: 482, prTitle: 'Add rate limiting', ranAt: RAN_AT, finishedAt, runs };
  };

  beforeEach(() => {
    reader = new FakeReader();
    tracker = new InMemoryRunStartTracker();
    useCase = new GetMultiAgentRun({ reader, tracker, clock });
  });

  it('AC-12: a non-uuid id and an unknown id both give not_found, and the first never reaches the reader', async () => {
    setRuns([run(0)]);
    const bad = await useCase.execute({ workspaceId: WS, id: 'nope' }).catch((e: unknown) => e);
    const unknown = await useCase
      .execute({ workspaceId: WS, id: '22222222-2222-4222-8222-222222222222' })
      .catch((e: unknown) => e);
    // both answer a not-found error
    expect([bad, unknown].map((e) => e instanceof NotFoundError && (e as NotFoundError).code)).toEqual(['not_found', 'not_found']);
    // the malformed id is rejected before any read
    expect(reader.gets).toEqual([`${WS}:22222222-2222-4222-8222-222222222222`]);
  });

  it('AC-12: another workspace gets not_found for an existing id', async () => {
    setRuns([run(0)]);
    // the reader scopes by workspace, so a foreign workspace sees nothing
    await expect(useCase.execute({ workspaceId: 'other', id: MULTI })).rejects.toMatchObject({ code: 'not_found' });
  });

  it('AC-13: a stored running run not yet started is queued; a started one is running', async () => {
    setRuns([run(0, { status: 'running' }), run(1, { status: 'running' })]);
    tracker.markStarted('run-0', NOW.getTime() - 4_000);
    const view = await useCase.execute({ workspaceId: WS, id: MULTI });
    // the first is running, the second still waits for a pool slot; the whole run is running
    expect([view.columns.map((c) => c.status), view.status]).toEqual([['running', 'queued'], 'running']);
  });

  it('C2: a started running column has duration now minus start, a queued one has null', async () => {
    setRuns([run(0, { status: 'running', durationMs: null }), run(1, { status: 'running', durationMs: null })]);
    tracker.markStarted('run-0', NOW.getTime() - 4_000);
    const view = await useCase.execute({ workspaceId: WS, id: MULTI });
    // the executor started run-0 4 s ago; run-1 has no duration yet
    expect(view.columns.map((c) => c.durationMs)).toEqual([4_000, null]);
  });

  it('AC-13: an ended column keeps its stored duration', async () => {
    setRuns([run(0, { durationMs: 7_777 })], new Date(NOW.getTime()));
    const view = await useCase.execute({ workspaceId: WS, id: MULTI });
    // finished runs are never re-derived from the tracker
    expect(view.columns[0]!.durationMs).toBe(7_777);
  });

  it('AC-10: an agent that is gone gives agent_id null and the stored name', async () => {
    setRuns([run(0, { agentId: null, currentName: null, snapshotName: 'Old name', findings: [finding('f1')] })]);
    const view = await useCase.execute({ workspaceId: WS, id: MULTI });
    // the column and its finding keep the stored name; no agent id
    expect({
      column: [view.columns[0]!.agentId, view.columns[0]!.agentName],
      finding: [view.columns[0]!.findings[0]!.attribution.agentId, view.columns[0]!.findings[0]!.attribution.agentName],
    }).toEqual({ column: [null, 'Old name'], finding: [null, 'Old name'] });
  });

  it('AC-65: no snapshot gives the current name, or "Deleted agent" when the agent is gone', async () => {
    setRuns([
      run(0, { snapshotName: null, currentName: 'Current' }),
      run(1, { snapshotName: null, currentName: null, agentId: null }),
    ]);
    const view = await useCase.execute({ workspaceId: WS, id: MULTI });
    // attribution falls back as AC-65 says
    expect(view.columns.map((c) => c.agentName)).toEqual(['Current', 'Deleted agent']);
  });

  it('AC-16: every finding carries a full attribution with the multi-run id', async () => {
    setRuns([run(0, { agentVersion: 4, findings: [finding('f1')] })]);
    const view = await useCase.execute({ workspaceId: WS, id: MULTI });
    // all six fields, with the parent id
    expect(view.columns[0]!.findings[0]!.attribution).toEqual({
      runId: 'run-0',
      agentId: 'agent-0',
      agentName: 'Agent 0',
      agentVersion: 4,
      source: 'local',
      multiRunId: MULTI,
    });
  });

  it('AC-14: totals follow the runs, wall time is finished_at minus ran_at', async () => {
    setRuns([run(0, { costUsd: 0.25, tokensIn: 3, tokensOut: 1 }), run(1, { costUsd: null, tokensIn: 4, tokensOut: 2 })], NOW);
    const view = await useCase.execute({ workspaceId: WS, id: MULTI });
    // one minute of wall time, the known cost, summed tokens, status done
    expect([view.totalDurationMs, view.totalCostUsd, view.totalTokensIn, view.totalTokensOut, view.status]).toEqual([
      60_000,
      0.25,
      7,
      3,
      'done',
    ]);
  });

  it('AC-14: wall time is null while a run is open', async () => {
    setRuns([run(0), run(1, { status: 'running' })], NOW);
    const view = await useCase.execute({ workspaceId: WS, id: MULTI });
    // a queued run keeps the wall time open
    expect(view.totalDurationMs).toBeNull();
  });

  it('EC-20: after a child run was deleted the counts and totals follow the remaining runs', async () => {
    setRuns([run(0, { tokensIn: 3 })], NOW);
    const view = await useCase.execute({ workspaceId: WS, id: MULTI });
    // one agent left
    expect([view.agentCount, view.totalTokensIn]).toEqual([1, 3]);
  });

  it('AC-69: no linked runs gives empty columns, rows and groups', async () => {
    setRuns([], NOW);
    const view = await useCase.execute({ workspaceId: WS, id: MULTI });
    // an empty review, not an error
    expect([view.columns, view.rows, view.groups, view.agentCount]).toEqual([[], [], [], 0]);
  });

  it('AC-24: a running agent gives a pending take in the location row', async () => {
    setRuns([run(0, { findings: [finding('f1')] }), run(1, { status: 'running' })]);
    tracker.markStarted('run-1', NOW.getTime());
    const view = await useCase.execute({ workspaceId: WS, id: MULTI });
    // pending, and no conflict because of it
    expect([view.rows[0]!.takes.map((t) => t.verdict), view.rows[0]!.isConflict]).toEqual([['WARNING', 'pending'], false]);
  });

  it('AC-19: groups list the duplicates of two agents with each member attribution', async () => {
    setRuns([
      run(0, { findings: [finding('f1', { category: 'security', severity: 'CRITICAL' })] }),
      run(1, { findings: [finding('f2', { category: 'security', severity: 'CRITICAL', title: 'other' })] }),
    ]);
    const view = await useCase.execute({ workspaceId: WS, id: MULTI });
    // one group of both findings with both agents
    expect(view.groups.map((g) => [g.id, g.memberIds, g.agents.map((a) => a.agentName)])).toEqual([
      ['g-f1', ['f1', 'f2'], ['Agent 0', 'Agent 1']],
    ]);
  });
});

describe('GetLatestMultiAgentRun', () => {
  it('AC-15: returns the pointer of the newest run, or null when the workspace has none', async () => {
    const reader = new FakeReader();
    const useCase = new GetLatestMultiAgentRun({ reader });
    const empty = await useCase.execute({ workspaceId: WS });
    reader.record = { id: MULTI, prId: 'pr-1', prNumber: 482, prTitle: 't', ranAt: RAN_AT, finishedAt: null, runs: [] };
    const found = await useCase.execute({ workspaceId: WS });
    // null first, then the pointer
    expect([empty, found]).toEqual([null, { id: MULTI, prId: 'pr-1', prNumber: 482 }]);
  });
});

describe('GetRunEstimates', () => {
  const rows = (agentId: string, n: number, over: Partial<EstimateRunRecord> = {}): EstimateRunRecord[] =>
    Array.from({ length: n }, () => ({ agentId, durationMs: 2_000, costUsd: 0.5, ...over }));

  it('AC-64: one entry per agent with counted runs, in agent id order', async () => {
    const useCase = new GetRunEstimates({
      reader: { lastDoneLocalRuns: async () => [...rows('b', 2), ...rows('a', 1, { costUsd: null })] },
    });
    // a (no cost) then b; an agent without runs has no entry at all
    expect(await useCase.execute({ workspaceId: WS })).toEqual([
      { agentId: 'a', estDurationMs: 2_000, estCostUsd: null, runsCounted: 1 },
      { agentId: 'b', estDurationMs: 2_000, estCostUsd: 0.5, runsCounted: 2 },
    ]);
  });

  it('AC-32: the reader is asked for the last 10 runs of the workspace', async () => {
    const seen: [string, number][] = [];
    const useCase = new GetRunEstimates({
      reader: { lastDoneLocalRuns: async (w, l) => (seen.push([w, l]), []) },
    });
    await useCase.execute({ workspaceId: WS });
    // the cap of 10 comes from the use case
    expect(seen).toEqual([[WS, 10]]);
  });
});
