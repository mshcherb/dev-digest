/* Builders for MultiAgentRun test data (results page components). */
import type { AgentColumn, AgentColumnFinding, Conflict, FindingGroup, MultiAgentRun } from "@devdigest/shared";

export function finding(id: string, over: Partial<AgentColumnFinding> = {}, agentName = "Security", runId = "run1"): AgentColumnFinding {
  return {
    id,
    severity: "WARNING",
    category: "security",
    title: `Title ${id}`,
    file: "src/a.ts",
    start_line: 10,
    end_line: 12,
    confidence: 0.8,
    rationale: `Rationale ${id}`,
    suggestion: null,
    kind: "finding",
    accepted_at: null,
    dismissed_at: null,
    attribution: { run_id: runId, agent_id: "a1", agent_name: agentName, agent_version: 1, source: "local", multi_run_id: "m1" },
    ...over,
  };
}

export function column(runId: string, name: string, over: Partial<AgentColumn> = {}): AgentColumn {
  return {
    run_id: runId,
    agent_id: `agent-${runId}`,
    agent_name: name,
    provider: "openrouter",
    model: "m",
    status: "done",
    verdict: "approve",
    score: 80,
    summary: `${name} summary`,
    duration_ms: 8000,
    cost_usd: 0.02,
    error: null,
    tokens_in: 100,
    tokens_out: 50,
    agent_version: 1,
    attribution: { run_id: runId, agent_id: `agent-${runId}`, agent_name: name, agent_version: 1, source: "local", multi_run_id: "m1" },
    findings: [],
    ...over,
  };
}

export function multiRun(over: Partial<MultiAgentRun> = {}): MultiAgentRun {
  const columns = over.columns ?? [column("run1", "Security"), column("run2", "Style")];
  return {
    id: "m1",
    pr_id: "pr1",
    pr_number: 7,
    pr_title: "Add login",
    ran_at: "2026-12-24T10:00:00.000Z",
    agent_count: columns.length,
    status: "done",
    finished_at: "2026-12-24T10:00:30.000Z",
    total_duration_ms: 30_000,
    total_cost_usd: 0.04,
    total_tokens_in: 200,
    total_tokens_out: 100,
    columns,
    conflicts: [],
    groups: [],
    ...over,
  };
}

export function conflict(over: Partial<Conflict> = {}): Conflict {
  return {
    file: "src/a.ts",
    line: 10,
    end_line: 12,
    title: "Row title",
    is_conflict: false,
    takes: [
      { agent_id: "a1", persona: "Security", verdict: "WARNING", note: "" },
      { agent_id: "a2", persona: "Style", verdict: "WARNING", note: "" },
    ],
    ...over,
  };
}

export function group(id: string, memberIds: string[], agents: { runId: string; name: string }[], over: Partial<FindingGroup> = {}): FindingGroup {
  return {
    id,
    file: "src/a.ts",
    start_line: 10,
    end_line: 12,
    severity: "CRITICAL",
    title: "Group title",
    representative_finding_id: memberIds[0] as string,
    member_finding_ids: memberIds,
    agents: agents.map((a) => ({ run_id: a.runId, agent_id: null, agent_name: a.name, agent_version: 1, source: "local" as const, multi_run_id: "m1" })),
    ...over,
  };
}
