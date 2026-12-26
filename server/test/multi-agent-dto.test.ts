import { describe, it, expect } from 'vitest';
import { AgentRunEstimate, FindingAttribution, MultiAgentRun, MultiAgentRunLatest } from '@devdigest/shared';
import { toEstimateDto, toLatestDto, toMultiAgentRunDto } from '../src/modules/reviews/http/multi-agent.dto.js';
import type { Attribution } from '../src/modules/reviews/domain/attribution.js';
import type { MultiAgentRunView } from '../src/modules/reviews/domain/multi-agent-run-view.js';

const attribution = (n: number): Attribution => ({
  runId: `run-${n}`,
  agentId: n === 1 ? null : `agent-${n}`,
  agentName: `Agent ${n}`,
  agentVersion: n === 1 ? null : n,
  source: 'local',
  multiRunId: 'multi-1',
});

const view = (): MultiAgentRunView => {
  const a0 = attribution(0);
  const a1 = attribution(1);
  const finding = (id: string, a: Attribution) => ({
    id,
    severity: 'CRITICAL' as const,
    category: 'security',
    title: 'Hardcoded key',
    file: 'src/config.ts',
    startLine: 11,
    endLine: 11,
    confidence: 0.9,
    rationale: 'why',
    suggestion: null,
    kind: 'finding',
    acceptedAt: new Date('2026-01-15T12:00:00Z'),
    dismissedAt: null,
    attribution: a,
  });
  const column = (a: Attribution, id: string) => ({
    runId: a.runId,
    agentId: a.agentId,
    agentName: a.agentName,
    provider: 'openai',
    model: 'm',
    status: 'done' as const,
    verdict: 'request_changes',
    score: 42,
    summary: 's',
    durationMs: 1_000,
    costUsd: 0.1,
    error: null,
    tokensIn: 10,
    tokensOut: 5,
    agentVersion: a.agentVersion,
    attribution: a,
    findings: [finding(id, a)],
  });
  return {
    id: 'multi-1',
    prId: 'pr-1',
    prNumber: 482,
    prTitle: 'Add rate limiting',
    ranAt: new Date('2026-01-15T11:59:00Z'),
    finishedAt: new Date('2026-01-15T12:00:00Z'),
    agentCount: 2,
    status: 'done',
    totalDurationMs: 60_000,
    totalCostUsd: 0.2,
    totalTokensIn: 20,
    totalTokensOut: 10,
    columns: [column(a0, 'f0'), column(a1, 'f1')],
    rows: [
      {
        file: 'src/config.ts',
        startLine: 11,
        endLine: 11,
        title: 'Hardcoded key',
        isConflict: false,
        takes: [
          { agentId: 'agent-0', agentName: 'Agent 0', verdict: 'CRITICAL', note: 'Hardcoded key' },
          { agentId: null, agentName: 'Agent 1', verdict: 'pending', note: '' },
        ],
      },
    ],
    groups: [
      {
        id: 'g-f0',
        file: 'src/config.ts',
        startLine: 11,
        endLine: 11,
        severity: 'CRITICAL',
        title: 'Hardcoded key',
        representativeId: 'f0',
        memberIds: ['f0', 'f1'],
        agents: [a0, a1],
      },
    ],
  };
};

describe('multi-agent DTO', () => {
  it('AC-12: the DTO parses with the MultiAgentRun contract', () => {
    // a contract mismatch would make the route answer 500
    expect(MultiAgentRun.safeParse(toMultiAgentRunDto(view())).success).toBe(true);
  });

  it('AC-16: every finding, column and group member has all six attribution fields', () => {
    const dto = toMultiAgentRunDto(view());
    const all = [
      ...dto.columns.flatMap((c) => [c.attribution, ...c.findings.map((f) => f.attribution)]),
      ...dto.groups.flatMap((g) => g.agents),
    ];
    // each parses as a full attribution and carries exactly the six keys
    expect(all.map((a) => [FindingAttribution.safeParse(a).success, Object.keys(a).sort()])).toEqual(
      all.map(() => [true, ['agent_id', 'agent_name', 'agent_version', 'multi_run_id', 'run_id', 'source']]),
    );
  });

  it('AC-10: a deleted agent maps to a null agent id with its stored name', () => {
    const dto = toMultiAgentRunDto(view());
    // column of the deleted agent
    expect([dto.columns[1]!.agent_id, dto.columns[1]!.agent_name, dto.columns[1]!.findings[0]!.attribution.agent_id]).toEqual([
      null,
      'Agent 1',
      null,
    ]);
  });

  it('AC-22: location rows map to the Conflict shape, with pending takes', () => {
    const [row] = toMultiAgentRunDto(view()).conflicts;
    // line is the start line, takes carry the agent name as persona
    expect(row).toEqual({
      file: 'src/config.ts',
      line: 11,
      end_line: 11,
      title: 'Hardcoded key',
      is_conflict: false,
      takes: [
        { agent_id: 'agent-0', persona: 'Agent 0', verdict: 'CRITICAL', note: 'Hardcoded key' },
        { agent_id: null, persona: 'Agent 1', verdict: 'pending', note: '' },
      ],
    });
  });

  it('AC-15: the latest pointer and null parse with their contract', () => {
    const found = toLatestDto({ id: 'm', prId: 'p', prNumber: 7 });
    // pointer fields are snake_case; null stays null
    expect([found, toLatestDto(null), MultiAgentRunLatest.safeParse(found).success]).toEqual([
      { id: 'm', pr_id: 'p', pr_number: 7 },
      null,
      true,
    ]);
  });

  it('AC-64: an estimate maps to the AgentRunEstimate contract', () => {
    const dto = toEstimateDto({ agentId: 'a', estDurationMs: 2000, estCostUsd: null, runsCounted: 3 });
    // the cost stays null when unknown
    expect([dto, AgentRunEstimate.safeParse(dto).success]).toEqual([
      { agent_id: 'a', est_duration_ms: 2000, est_cost_usd: null, runs_counted: 3 },
      true,
    ]);
  });
});
