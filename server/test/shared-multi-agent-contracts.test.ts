// Covers:
// - AC-02: RunRequest keeps `agentIds` and stays permissive (empty array accepted; the rule is behaviour, not schema)
// - E-1 (SPEC-04 Contracts): ReviewRunResponse requires `multi_run_id`, a string or null
// - AC-65 / E-2: FindingAttribution fields, `source` local|ci, nullable agent_id and multi_run_id
// - AC-10 / AC-13 / E-3: AgentColumn takes a null agent_id, the queued and cancelled statuses, and carries error, tokens, version, attribution
// - E-4: AgentColumnFinding carries the full finding-card fields and an attribution
// - E-5: ConflictTake verdicts failed|cancelled|pending|ignored|Severity, null agent_id; Conflict needs end_line and is_conflict
// - AC-14 / E-6: MultiAgentRun status values, null total_duration_ms while running, token totals, groups
// - E-7: FindingGroup, MultiAgentRunLatest (nullable) shapes
// - AC-64 / E-8: AgentRunEstimate requires runs_counted >= 1
// - E-9 (Shared agreements item 2): RunTrace grounding_dropped and config.commit_sha / config.dependencies round-trip; a legacy trace still parses
import { describe, it, expect } from 'vitest';
import * as shared from '../src/vendor/shared/index.js';

// Reads a schema off the barrel and fails with a clear message when it is not exported yet.
function schema(name: string): { parse: (v: unknown) => any; safeParse: (v: unknown) => { success: boolean; data?: any } } {
  const s = (shared as Record<string, unknown>)[name];
  expect(s, `${name} is exported from @devdigest/shared`).toBeDefined();
  return s as any;
}

const UUID = '33333333-3333-4333-8333-333333333333';
const NOW = '2026-12-23T10:00:00.000Z';

const attribution = {
  run_id: 'run-1', agent_id: 'agent-1', agent_name: 'Security', agent_version: 3, source: 'local', multi_run_id: 'multi-1',
};
const colFinding = {
  id: 'f1', severity: 'WARNING', category: 'bug', title: 't', file: 'src/a.ts', start_line: 3, end_line: 5,
  confidence: 0.8, rationale: 'because', suggestion: 'do x', kind: null, accepted_at: null, dismissed_at: null, attribution,
};
const column = {
  run_id: 'run-1', agent_id: 'agent-1', agent_name: 'Security', provider: 'openai', model: 'gpt-x', status: 'done',
  verdict: 'comment', score: 80, summary: 's', duration_ms: 1000, cost_usd: 0.01, error: null, tokens_in: 10, tokens_out: 5,
  agent_version: 3, attribution, findings: [colFinding],
};
const take = { agent_id: 'agent-1', persona: 'Security', verdict: 'WARNING', note: 'n' };
const conflict = { file: 'src/a.ts', line: 3, end_line: 5, title: 't', is_conflict: true, takes: [take] };
const group = {
  id: 'g1', file: 'src/a.ts', start_line: 3, end_line: 5, severity: 'CRITICAL', title: 't',
  representative_finding_id: 'f1', member_finding_ids: ['f1', 'f2'], agents: [attribution],
};
const multiRun = {
  id: 'multi-1', pr_id: UUID, pr_number: 7, pr_title: 'Add x', ran_at: NOW, agent_count: 1, status: 'done',
  finished_at: NOW, total_duration_ms: 1200, total_cost_usd: 0.02, total_tokens_in: 10, total_tokens_out: 5,
  columns: [column], conflicts: [conflict], groups: [group],
};
const without = (o: Record<string, unknown>, key: string) => {
  const { [key]: _omit, ...rest } = o;
  return rest;
};

describe('shared multi-agent contracts (server copy)', () => {
  it('AC-02: RunRequest keeps agentIds and accepts an empty array', () => {
    const RunRequest = schema('RunRequest');
    // The contract is permissive: the 1-8 distinct ids rule is a 400 from the route, not a schema failure.
    expect(RunRequest.parse({ agentIds: ['a', 'b'] })).toEqual({ agentIds: ['a', 'b'] });
    expect(RunRequest.parse({ agentIds: [] })).toEqual({ agentIds: [] });
    expect(RunRequest.parse({ agentIds: Array(9).fill('a'), agentId: 'x' }).agentIds).toHaveLength(9);
    // Existing fields still work and agentIds stays optional.
    expect(RunRequest.parse({ agentId: 'a', all: true })).toEqual({ agentId: 'a', all: true });
    expect(RunRequest.parse({})).toEqual({});
    expect(RunRequest.safeParse({ agentIds: [1] }).success).toBe(false);
  });

  it('E-1: ReviewRunResponse requires multi_run_id as string or null', () => {
    const ReviewRunResponse = schema('ReviewRunResponse');
    const base = { pr_id: UUID, runs: [{ run_id: 'r', agent_id: 'a', agent_name: 'A' }], reviews: [] };
    expect(ReviewRunResponse.parse({ ...base, multi_run_id: 'multi-1' }).multi_run_id).toBe('multi-1');
    expect(ReviewRunResponse.parse({ ...base, multi_run_id: null }).multi_run_id).toBeNull();
    // Required, not optional.
    expect(ReviewRunResponse.safeParse(base).success).toBe(false);
    expect(ReviewRunResponse.safeParse({ ...base, multi_run_id: 5 }).success).toBe(false);
    // ReviewRunTarget.agent_id stays a non-null string.
    expect(ReviewRunResponse.safeParse({ ...base, multi_run_id: null, runs: [{ run_id: 'r', agent_id: null, agent_name: 'A' }] }).success).toBe(false);
  });

  it('AC-65: FindingAttribution parses a local and a CI sample and rejects bad ones', () => {
    const FindingAttribution = schema('FindingAttribution');
    expect(FindingAttribution.parse(attribution)).toEqual(attribution);
    const ci = { ...attribution, agent_id: null, agent_version: null, source: 'ci', multi_run_id: null };
    expect(FindingAttribution.parse(ci)).toEqual(ci);
    expect(FindingAttribution.safeParse({ ...attribution, source: 'manual' }).success).toBe(false);
    expect(FindingAttribution.safeParse({ ...attribution, agent_version: 1.5 }).success).toBe(false);
    for (const key of Object.keys(attribution)) {
      expect(FindingAttribution.safeParse(without(attribution, key)).success, `${key} is required`).toBe(false);
    }
  });

  it('AC-10: AgentColumn accepts a null agent_id (deleted agent) and keeps every new field', () => {
    const AgentColumn = schema('AgentColumn');
    expect(AgentColumn.parse(column)).toEqual(column);
    const deleted = { ...column, agent_id: null, agent_name: 'Deleted agent', agent_version: null, tokens_in: null, tokens_out: null };
    expect(AgentColumn.parse(deleted)).toEqual(deleted);
    expect(AgentColumn.parse({ ...column, status: 'failed', error: 'boom' }).error).toBe('boom');
    for (const key of ['error', 'tokens_in', 'tokens_out', 'agent_version', 'attribution']) {
      expect(AgentColumn.safeParse(without(column, key)).success, `${key} is required`).toBe(false);
    }
  });

  it('AC-13: AgentColumn status accepts queued and cancelled besides done, failed, running', () => {
    const AgentColumn = schema('AgentColumn');
    for (const status of ['done', 'failed', 'running', 'queued', 'cancelled']) {
      expect(AgentColumn.parse({ ...column, status }).status).toBe(status);
    }
    expect(AgentColumn.safeParse({ ...column, status: 'partial' }).success).toBe(false);
  });

  it('E-4: AgentColumnFinding carries the finding-card fields and an attribution', () => {
    const AgentColumnFinding = schema('AgentColumnFinding');
    expect(AgentColumnFinding.parse(colFinding)).toEqual(colFinding);
    const acted = { ...colFinding, suggestion: null, accepted_at: NOW, dismissed_at: NOW };
    expect(AgentColumnFinding.parse(acted)).toEqual(acted);
    for (const key of ['end_line', 'confidence', 'rationale', 'suggestion', 'accepted_at', 'dismissed_at', 'attribution']) {
      expect(AgentColumnFinding.safeParse(without(colFinding, key)).success, `${key} is required`).toBe(false);
    }
  });

  it('E-5: ConflictTake takes every verdict and a null agent_id; Conflict needs end_line and is_conflict', () => {
    const ConflictTake = schema('ConflictTake');
    const Conflict = schema('Conflict');
    for (const verdict of ['CRITICAL', 'WARNING', 'SUGGESTION', 'ignored', 'failed', 'cancelled', 'pending']) {
      expect(ConflictTake.parse({ ...take, verdict }).verdict).toBe(verdict);
    }
    expect(ConflictTake.safeParse({ ...take, verdict: 'done' }).success).toBe(false);
    expect(ConflictTake.parse({ ...take, agent_id: null }).agent_id).toBeNull();
    expect(Conflict.parse(conflict)).toEqual(conflict);
    expect(Conflict.parse({ ...conflict, is_conflict: false }).is_conflict).toBe(false);
    expect(Conflict.safeParse(without(conflict, 'end_line')).success).toBe(false);
    expect(Conflict.safeParse(without(conflict, 'is_conflict')).success).toBe(false);
  });

  it('AC-14: MultiAgentRun takes a null total_duration_ms while running, status partial and the new totals', () => {
    const MultiAgentRun = schema('MultiAgentRun');
    expect(MultiAgentRun.parse(multiRun)).toEqual(multiRun);
    const running = { ...multiRun, status: 'running', finished_at: null, total_duration_ms: null };
    expect(MultiAgentRun.parse(running)).toEqual(running);
    for (const status of ['running', 'done', 'partial', 'failed']) {
      expect(MultiAgentRun.parse({ ...multiRun, status }).status).toBe(status);
    }
    // queued and cancelled are column statuses, not run statuses.
    expect(MultiAgentRun.safeParse({ ...multiRun, status: 'queued' }).success).toBe(false);
    for (const key of ['pr_title', 'status', 'finished_at', 'total_tokens_in', 'total_tokens_out', 'groups']) {
      expect(MultiAgentRun.safeParse(without(multiRun, key)).success, `${key} is required`).toBe(false);
    }
  });

  it('E-7: FindingGroup parses and MultiAgentRunLatest is a pointer or null', () => {
    const FindingGroup = schema('FindingGroup');
    const MultiAgentRunLatest = schema('MultiAgentRunLatest');
    expect(FindingGroup.parse(group)).toEqual(group);
    expect(FindingGroup.safeParse({ ...group, severity: 'HIGH' }).success).toBe(false);
    expect(FindingGroup.safeParse(without(group, 'member_finding_ids')).success).toBe(false);
    expect(FindingGroup.safeParse(without(group, 'agents')).success).toBe(false);
    const latest = { id: 'multi-1', pr_id: UUID, pr_number: 7 };
    expect(MultiAgentRunLatest.parse(latest)).toEqual(latest);
    expect(MultiAgentRunLatest.parse(null)).toBeNull();
    expect(MultiAgentRunLatest.safeParse({ id: 'multi-1' }).success).toBe(false);
  });

  it('AC-64: AgentRunEstimate requires runs_counted of at least 1', () => {
    const AgentRunEstimate = schema('AgentRunEstimate');
    const est = { agent_id: 'a', est_duration_ms: 1500, est_cost_usd: 0.03, runs_counted: 1 };
    expect(AgentRunEstimate.parse(est)).toEqual(est);
    expect(AgentRunEstimate.parse({ ...est, est_cost_usd: null }).est_cost_usd).toBeNull();
    expect(AgentRunEstimate.safeParse({ ...est, runs_counted: 0 }).success).toBe(false);
    expect(AgentRunEstimate.safeParse({ ...est, est_duration_ms: 1.5 }).success).toBe(false);
    expect(AgentRunEstimate.safeParse(without(est, 'agent_id')).success).toBe(false);
  });

  it('E-9: RunTrace round-trips grounding_dropped and the two config fields; a legacy trace still parses', () => {
    const RunTrace = schema('RunTrace');
    const legacy = {
      config: { agent: 'A', model: 'm', source: 'local' },
      stats: { duration_ms: 1, tokens_in: 1, tokens_out: 1, cost_usd: null, findings: 0, grounding: '0/0' },
      prompt_assembly: { system: 's', user: 'u' },
      tool_calls: [], raw_output: '', memory_pulled: [], specs_read: [], log: [],
    };
    const parsedLegacy = RunTrace.parse(legacy);
    expect(parsedLegacy.grounding_dropped).toBeUndefined();
    expect(parsedLegacy.config.commit_sha).toBeUndefined();
    expect(parsedLegacy.config.dependencies).toBeUndefined();

    const dropped = [{ file: 'src/a.ts', line: 4, title: 'x', reason: 'lines do not intersect' }];
    const full = {
      ...legacy,
      config: { ...legacy.config, commit_sha: 'abc123', dependencies: { lodash: '4.17.21' } },
      grounding_dropped: dropped,
    };
    const parsed = RunTrace.parse(full);
    expect(parsed.grounding_dropped).toEqual(dropped);
    expect(parsed.config.commit_sha).toBe('abc123');
    expect(parsed.config.dependencies).toEqual({ lodash: '4.17.21' });
    // Bad shapes are rejected, not stripped.
    expect(RunTrace.safeParse({ ...full, grounding_dropped: [{ file: 'a', line: 1.5, title: 't', reason: 'r' }] }).success).toBe(false);
    expect(RunTrace.safeParse({ ...full, grounding_dropped: [{ file: 'a', line: 1, title: 't' }] }).success).toBe(false);
    expect(RunTrace.safeParse({ ...full, config: { ...full.config, dependencies: { a: 1 } } }).success).toBe(false);
  });
});
