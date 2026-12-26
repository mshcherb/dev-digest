/** Location rows of the "where agents disagree" block (pure and deterministic). */
import type { ColumnStatus } from './multi-agent-status.js';
import {
  clusterByLocation,
  compareRepresentative,
  pickRepresentative,
  type GroupableFinding,
  type GroupSeverity,
} from './finding-grouping.js';

/** One agent run, in column order. */
export interface RowRun {
  runId: string;
  agentId: string | null;
  agentName: string;
  status: ColumnStatus;
}

export type TakeVerdict = GroupSeverity | 'ignored' | 'failed' | 'cancelled' | 'pending';

export interface LocationTake {
  agentId: string | null;
  agentName: string;
  verdict: TakeVerdict;
  /** Title of the agent's best finding in the cluster, else empty. */
  note: string;
}

export interface LocationRow {
  file: string;
  startLine: number;
  endLine: number;
  /** Title of the cluster's best finding (AC-19 order). */
  title: string;
  isConflict: boolean;
  /** One per run, in column order. */
  takes: LocationTake[];
}

function takeFor(run: RowRun, own: readonly GroupableFinding[]): LocationTake {
  const base = { agentId: run.agentId, agentName: run.agentName };
  switch (run.status) {
    case 'failed':
      return { ...base, verdict: 'failed', note: '' };
    case 'cancelled':
      return { ...base, verdict: 'cancelled', note: '' };
    case 'running':
    case 'queued':
      return { ...base, verdict: 'pending', note: '' };
    case 'done': {
      if (own.length === 0) return { ...base, verdict: 'ignored', note: '' };
      const best = pickRepresentative(own);
      return { ...base, verdict: best.severity, note: best.title };
    }
  }
}

/**
 * Conflict among the agents that ended `done` only: some flagged and some did
 * not, or the flagging agents gave different severities (AC-22).
 */
export function isConflict(takes: readonly LocationTake[], runs: readonly RowRun[]): boolean {
  const done = takes.filter((_, i) => runs[i]!.status === 'done');
  const flagged = done.filter((t) => t.verdict !== 'ignored');
  const ignored = done.length - flagged.length;
  if (flagged.length > 0 && ignored > 0) return true;
  return new Set(flagged.map((t) => t.verdict)).size > 1;
}

/** One row per location cluster, ordered by `(file, start, end)`. */
export function buildLocationRows(
  findings: readonly GroupableFinding[],
  runs: readonly RowRun[],
): LocationRow[] {
  return clusterByLocation(findings).map((cluster) => {
    const takes = runs.map((run) =>
      takeFor(run, cluster.findings.filter((f) => f.runId === run.runId)),
    );
    const title = [...cluster.findings].sort(compareRepresentative)[0]!.title;
    return {
      file: cluster.file,
      startLine: cluster.startLine,
      endLine: cluster.endLine,
      title,
      isConflict: isConflict(takes, runs),
      takes,
    };
  });
}

