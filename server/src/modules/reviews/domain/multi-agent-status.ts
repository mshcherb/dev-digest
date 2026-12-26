/** Status, live duration and totals of a multi-agent run (pure; no I/O, no clock). */

export type ColumnStatus = 'done' | 'failed' | 'running' | 'queued' | 'cancelled';
export type MultiRunStatus = 'running' | 'done' | 'partial' | 'failed';

/**
 * Status of one column. A stored `running` run the executor has not started yet
 * is `queued` (derived, never stored). A missing or unknown stored status is a
 * run that never reported an end, so `failed`.
 */
export function columnStatus(stored: string | null, startedAtMs: number | undefined): ColumnStatus {
  switch (stored) {
    case 'running':
      return startedAtMs === undefined ? 'queued' : 'running';
    case 'done':
    case 'failed':
    case 'cancelled':
      return stored;
    default:
      return 'failed';
  }
}

/**
 * `running` while any run is queued or running; else `done` when all ended
 * `done`; `partial` when some ended `done` and some did not; else `failed`.
 * No runs at all counts as `done` (nothing is pending, nothing failed).
 */
export function multiRunStatus(statuses: readonly ColumnStatus[]): MultiRunStatus {
  if (statuses.some((s) => s === 'running' || s === 'queued')) return 'running';
  const done = statuses.filter((s) => s === 'done').length;
  if (done === statuses.length) return 'done';
  return done > 0 ? 'partial' : 'failed';
}

/** Time since the executor started a run (C2); never negative. */
export function liveDurationMs(startedAtMs: number, nowMs: number): number {
  return Math.max(0, nowMs - startedAtMs);
}

export interface RunTotalsInput {
  status: ColumnStatus;
  costUsd: number | null;
  tokensIn: number | null;
  tokensOut: number | null;
}

export interface RunTotals {
  /** Wall time `finished_at - ran_at`; null while any run is queued or running, or `finished_at` is unset. */
  totalDurationMs: number | null;
  /** Sum of the known costs; null when no run has a known cost. */
  totalCostUsd: number | null;
  totalTokensIn: number;
  totalTokensOut: number;
}

export function runTotals(
  runs: readonly RunTotalsInput[],
  ranAtMs: number,
  finishedAtMs: number | null,
): RunTotals {
  const open = runs.some((r) => r.status === 'running' || r.status === 'queued');
  const costs = runs.map((r) => r.costUsd).filter((c): c is number => c !== null);
  return {
    totalDurationMs: open || finishedAtMs === null ? null : Math.max(0, finishedAtMs - ranAtMs),
    totalCostUsd: costs.length === 0 ? null : costs.reduce((a, b) => a + b, 0),
    totalTokensIn: runs.reduce((a, r) => a + (r.tokensIn ?? 0), 0),
    totalTokensOut: runs.reduce((a, r) => a + (r.tokensOut ?? 0), 0),
  };
}
