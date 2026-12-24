import { z } from 'zod';
import { Severity } from './findings.js';

/**
 * A5 — Observability / Multi-agent contracts (L07), extended for SPEC-04.
 *
 * These sit alongside A2's `review-api.ts`:
 *   - FindingAttribution   which run / agent / version produced a finding
 *   - MultiAgentRun        the response of GET /multi-agent-runs/:id
 *   - AgentColumn          one agent's column in the multi-agent view
 *   - FindingGroup         findings from several agents on the same location
 *   - Conflict / ConflictTake  location rows: where agents agree or disagree
 *   - MultiAgentRunLatest  the response of GET /multi-agent-runs/latest
 *   - AgentRunEstimate     an item of GET /run-estimates
 *   - AgentStats           per-agent quality aggregates (GET /agents/:id/stats)
 *   - CuratorResult        the cross-session memory curator outcome
 *
 * The single-document run trace itself stays in `contracts/trace.ts` (RunTrace).
 */

// ---------------------------------------------------------------------------
// Multi-Agent Review
// ---------------------------------------------------------------------------

/** Who produced a finding: the stored agent snapshot of one run. */
export const FindingAttribution = z.object({
  run_id: z.string(),
  agent_id: z.string().nullable(),
  /** Stored snapshot, else the current agent name, else "Deleted agent". */
  agent_name: z.string(),
  agent_version: z.number().int().nullable(),
  source: z.enum(['local', 'ci']),
  multi_run_id: z.string().nullable(),
});
export type FindingAttribution = z.infer<typeof FindingAttribution>;

/** A finding as surfaced in a multi-agent column (what a finding card needs). */
export const AgentColumnFinding = z.object({
  id: z.string(),
  severity: Severity,
  category: z.string(),
  title: z.string(),
  file: z.string(),
  start_line: z.number().int(),
  end_line: z.number().int(),
  confidence: z.number(),
  rationale: z.string(),
  suggestion: z.string().nullable(),
  kind: z.string().nullish(),
  accepted_at: z.string().nullable(),
  dismissed_at: z.string().nullable(),
  attribution: FindingAttribution,
});
export type AgentColumnFinding = z.infer<typeof AgentColumnFinding>;

/** One agent's result column in the multi-agent review. */
export const AgentColumn = z.object({
  run_id: z.string(),
  /** Null when the agent was deleted after the run. */
  agent_id: z.string().nullable(),
  agent_name: z.string(),
  provider: z.string().nullable(),
  model: z.string().nullable(),
  /** `queued` is derived (never stored); `cancelled` is a cancelled run. */
  status: z.enum(['done', 'failed', 'running', 'queued', 'cancelled']),
  verdict: z.string().nullable(),
  score: z.number().int().nullable(),
  summary: z.string().nullable(),
  duration_ms: z.number().int().nullable(),
  cost_usd: z.number().nullable(),
  error: z.string().nullable(),
  tokens_in: z.number().int().nullable(),
  tokens_out: z.number().int().nullable(),
  agent_version: z.number().int().nullable(),
  attribution: FindingAttribution,
  findings: z.array(AgentColumnFinding),
});
export type AgentColumn = z.infer<typeof AgentColumn>;

/** One agent's stance on a contended file:line. */
export const ConflictTake = z.object({
  /** Null when the agent was deleted after the run. */
  agent_id: z.string().nullable(),
  /** The agent name. */
  persona: z.string(),
  /** Severity if flagged; `ignored` = did not flag; the rest are run states. */
  verdict: z.union([
    Severity,
    z.literal('ignored'),
    z.literal('failed'),
    z.literal('cancelled'),
    z.literal('pending'),
  ]),
  note: z.string(),
});
export type ConflictTake = z.infer<typeof ConflictTake>;

/**
 * A location row: a file range that at least one agent flagged. `is_conflict`
 * is true where agents disagree (one did not flag it, or severities differ).
 * Computed from persisted findings; not stored.
 */
export const Conflict = z.object({
  file: z.string(),
  /** Start line (kept for older readers). */
  line: z.number().int(),
  end_line: z.number().int(),
  title: z.string(),
  is_conflict: z.boolean(),
  takes: z.array(ConflictTake),
});
export type Conflict = z.infer<typeof Conflict>;

/** Findings of several agents that point at the same location. */
export const FindingGroup = z.object({
  id: z.string(),
  file: z.string(),
  start_line: z.number().int(),
  end_line: z.number().int(),
  /** Highest severity among the members. */
  severity: Severity,
  title: z.string(),
  representative_finding_id: z.string(),
  member_finding_ids: z.array(z.string()),
  agents: z.array(FindingAttribution),
});
export type FindingGroup = z.infer<typeof FindingGroup>;

/** Response of GET /multi-agent-runs/:id. */
export const MultiAgentRun = z.object({
  id: z.string(),
  pr_id: z.string(),
  pr_number: z.number().int().nullish(),
  pr_title: z.string(),
  ran_at: z.string(),
  agent_count: z.number().int(),
  status: z.enum(['running', 'done', 'partial', 'failed']),
  finished_at: z.string().nullable(),
  /** Wall time; null while the run is `running`. */
  total_duration_ms: z.number().int().nullable(),
  total_cost_usd: z.number().nullable(),
  total_tokens_in: z.number().int(),
  total_tokens_out: z.number().int(),
  columns: z.array(AgentColumn),
  conflicts: z.array(Conflict),
  groups: z.array(FindingGroup),
});
export type MultiAgentRun = z.infer<typeof MultiAgentRun>;

/** Response of GET /multi-agent-runs/latest: a pointer, or null when none. */
export const MultiAgentRunLatest = z
  .object({
    id: z.string(),
    pr_id: z.string(),
    pr_number: z.number().int(),
  })
  .nullable();
export type MultiAgentRunLatest = z.infer<typeof MultiAgentRunLatest>;

/** Item of GET /run-estimates (only agents with counted runs). */
export const AgentRunEstimate = z.object({
  agent_id: z.string(),
  est_duration_ms: z.number().int(),
  est_cost_usd: z.number().nullable(),
  runs_counted: z.number().int().min(1),
});
export type AgentRunEstimate = z.infer<typeof AgentRunEstimate>;

// ---------------------------------------------------------------------------
// Per-agent Stats (GET /agents/:id/stats)
// ---------------------------------------------------------------------------

/** A single (date, value) point for a sparkline/trend. */
export const StatPoint = z.object({ label: z.string(), value: z.number() });
export type StatPoint = z.infer<typeof StatPoint>;

export const AgentStats = z.object({
  agent_id: z.string(),
  agent_name: z.string(),
  runs: z.number().int(),
  findings_total: z.number().int(),
  /** accept-rate is the headline quality signal. 0..1 over acted findings. */
  accepted: z.number().int(),
  dismissed: z.number().int(),
  pending: z.number().int(),
  accept_rate: z.number().nullable(),
  dismiss_rate: z.number().nullable(),
  avg_findings_per_run: z.number().nullable(),
  total_cost_usd: z.number().nullable(),
  avg_cost_usd: z.number().nullable(),
  avg_latency_ms: z.number().nullable(),
  findings_by_severity: z.object({
    CRITICAL: z.number().int(),
    WARNING: z.number().int(),
    SUGGESTION: z.number().int(),
  }),
  /** recent runs for a small trend chart (oldest→newest). */
  trend: z.array(StatPoint),
});
export type AgentStats = z.infer<typeof AgentStats>;

// ---------------------------------------------------------------------------
// Cross-session memory curator
// ---------------------------------------------------------------------------

/** A merge the curator performed (or would perform in dry-run). */
export const CuratorMerge = z.object({
  kept_id: z.string(),
  merged_ids: z.array(z.string()),
  content: z.string(),
  similarity: z.number(),
});
export type CuratorMerge = z.infer<typeof CuratorMerge>;

export const CuratorResult = z.object({
  scanned: z.number().int(),
  merges: z.array(CuratorMerge),
  removed: z.number().int(),
  dry_run: z.boolean(),
});
export type CuratorResult = z.infer<typeof CuratorResult>;
