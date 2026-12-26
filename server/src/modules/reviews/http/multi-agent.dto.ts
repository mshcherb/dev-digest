import type {
  AgentColumn,
  AgentRunEstimate,
  Conflict,
  FindingAttribution,
  FindingGroup,
  MultiAgentRun,
  MultiAgentRunLatest,
} from '@devdigest/shared';
import type { Attribution } from '../domain/attribution.js';
import type { ColumnView, GroupView, MultiAgentRunView } from '../domain/multi-agent-run-view.js';
import type { LocationRow } from '../domain/location-rows.js';
import type { AgentEstimateView } from '../application/get-run-estimates.js';

const iso = (d: Date | null): string | null => (d ? d.toISOString() : null);

export function toAttributionDto(a: Attribution): FindingAttribution {
  return {
    run_id: a.runId,
    agent_id: a.agentId,
    agent_name: a.agentName,
    agent_version: a.agentVersion,
    source: a.source,
    multi_run_id: a.multiRunId,
  };
}

function toColumnDto(c: ColumnView): AgentColumn {
  return {
    run_id: c.runId,
    agent_id: c.agentId,
    agent_name: c.agentName,
    provider: c.provider,
    model: c.model,
    status: c.status,
    verdict: c.verdict,
    score: c.score,
    summary: c.summary,
    duration_ms: c.durationMs,
    cost_usd: c.costUsd,
    error: c.error,
    tokens_in: c.tokensIn,
    tokens_out: c.tokensOut,
    agent_version: c.agentVersion,
    attribution: toAttributionDto(c.attribution),
    findings: c.findings.map((f) => ({
      id: f.id,
      severity: f.severity,
      category: f.category,
      title: f.title,
      file: f.file,
      start_line: f.startLine,
      end_line: f.endLine,
      confidence: f.confidence,
      rationale: f.rationale,
      suggestion: f.suggestion,
      kind: f.kind,
      accepted_at: iso(f.acceptedAt),
      dismissed_at: iso(f.dismissedAt),
      attribution: toAttributionDto(f.attribution),
    })),
  };
}

function toRowDto(r: LocationRow): Conflict {
  return {
    file: r.file,
    line: r.startLine,
    end_line: r.endLine,
    title: r.title,
    is_conflict: r.isConflict,
    takes: r.takes.map((t) => ({ agent_id: t.agentId, persona: t.agentName, verdict: t.verdict, note: t.note })),
  };
}

function toGroupDto(g: GroupView): FindingGroup {
  return {
    id: g.id,
    file: g.file,
    start_line: g.startLine,
    end_line: g.endLine,
    severity: g.severity,
    title: g.title,
    representative_finding_id: g.representativeId,
    member_finding_ids: g.memberIds,
    agents: g.agents.map(toAttributionDto),
  };
}

export function toMultiAgentRunDto(v: MultiAgentRunView): MultiAgentRun {
  return {
    id: v.id,
    pr_id: v.prId,
    pr_number: v.prNumber,
    pr_title: v.prTitle,
    ran_at: v.ranAt.toISOString(),
    agent_count: v.agentCount,
    status: v.status,
    finished_at: iso(v.finishedAt),
    total_duration_ms: v.totalDurationMs,
    total_cost_usd: v.totalCostUsd,
    total_tokens_in: v.totalTokensIn,
    total_tokens_out: v.totalTokensOut,
    columns: v.columns.map(toColumnDto),
    conflicts: v.rows.map(toRowDto),
    groups: v.groups.map(toGroupDto),
  };
}

export function toLatestDto(p: { id: string; prId: string; prNumber: number } | null): MultiAgentRunLatest {
  return p ? { id: p.id, pr_id: p.prId, pr_number: p.prNumber } : null;
}

export function toEstimateDto(e: AgentEstimateView): AgentRunEstimate {
  return {
    agent_id: e.agentId,
    est_duration_ms: e.estDurationMs,
    est_cost_usd: e.estCostUsd,
    runs_counted: e.runsCounted,
  };
}
