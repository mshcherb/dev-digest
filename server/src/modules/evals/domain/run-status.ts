import { type CaseOutcome, type RunMetrics } from './metrics.js';

export type RunStatus = 'running' | 'completed' | 'completed_with_errors' | 'failed';
export type RunScope = 'full' | 'single';
export type FailReason = 'no_case_scored' | 'interrupted' | 'store_failed' | 'internal';

export interface FinalStatus {
  status: Exclude<RunStatus, 'running'>;
  failReason: FailReason | null;
}

/** Status of a run whose cases have all ended: every case scored, some in error, or none scored. */
export function finalStatus(results: readonly CaseOutcome[]): FinalStatus {
  const scored = results.filter((r) => r.status === 'scored').length;
  if (scored === 0) return { status: 'failed', failReason: 'no_case_scored' };
  if (scored === results.length) return { status: 'completed', failReason: null };
  return { status: 'completed_with_errors', failReason: null };
}

/** Metrics of a failed run: ratios null, score counters 0; coverage counts (scored/errors/total) stay real, so an interrupted run still reads "N of M scored". */
export function nullMetrics(results: readonly CaseOutcome[]): RunMetrics {
  return {
    recall: null,
    precision: null,
    grounding: null,
    tp: 0,
    mustFindTotal: 0,
    fp: 0,
    kept: 0,
    dropped: 0,
    duplicates: 0,
    unlabelled: 0,
    passed: 0,
    scored: results.filter((r) => r.status === 'scored').length,
    errors: results.filter((r) => r.status === 'error').length,
    total: results.length,
  };
}

/** Tiles, dashboard, deltas, trends and comparison use full runs that ended with at least one scored case. */
export function isUsable(run: { scope: RunScope; status: RunStatus }): boolean {
  return run.scope === 'full' && (run.status === 'completed' || run.status === 'completed_with_errors');
}

/**
 * The note "a newer full run is running or failed" (AC-65, AC-72): the agent's newest full run when it
 * is not usable. A usable newest full run is the one the tiles already show, so there is no note.
 */
export function newerFullRun(
  newestFull: { id: string; status: RunStatus } | null,
): { id: string; status: RunStatus } | null {
  return newestFull && (newestFull.status === 'running' || newestFull.status === 'failed') ? newestFull : null;
}
