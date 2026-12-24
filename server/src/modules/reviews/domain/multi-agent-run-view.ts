/** What `GET /multi-agent-runs/:id` shows, in domain terms (the http ring maps it to the contract). */
import type { Attribution } from './attribution.js';
import type { ColumnStatus, MultiRunStatus } from './multi-agent-status.js';
import type { DuplicateGroup, GroupSeverity } from './finding-grouping.js';
import type { LocationRow } from './location-rows.js';

export interface FindingView {
  id: string;
  severity: GroupSeverity;
  category: string;
  title: string;
  file: string;
  startLine: number;
  endLine: number;
  confidence: number;
  rationale: string;
  suggestion: string | null;
  kind: string | null;
  acceptedAt: Date | null;
  dismissedAt: Date | null;
  attribution: Attribution;
}

export interface ColumnView {
  runId: string;
  agentId: string | null;
  agentName: string;
  provider: string | null;
  model: string | null;
  status: ColumnStatus;
  verdict: string | null;
  score: number | null;
  summary: string | null;
  /** Running: time since the executor started it (C2); queued: null; else the stored duration. */
  durationMs: number | null;
  costUsd: number | null;
  error: string | null;
  tokensIn: number | null;
  tokensOut: number | null;
  agentVersion: number | null;
  attribution: Attribution;
  findings: FindingView[];
}

export interface GroupView extends Omit<DuplicateGroup, 'members'> {
  memberIds: string[];
  agents: Attribution[];
}

export interface MultiAgentRunView {
  id: string;
  prId: string;
  prNumber: number;
  prTitle: string;
  ranAt: Date;
  finishedAt: Date | null;
  agentCount: number;
  status: MultiRunStatus;
  totalDurationMs: number | null;
  totalCostUsd: number | null;
  totalTokensIn: number;
  totalTokensOut: number;
  columns: ColumnView[];
  rows: LocationRow[];
  groups: GroupView[];
}
