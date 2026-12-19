import { diffConfig, type ConfigDiff, type RunConfig } from './config-diff.js';
import { aggregate, type CaseOutcome } from './metrics.js';

/** A case result of a run, with what it takes to tell whether two runs share the case. */
export interface ComparedResult extends CaseOutcome {
  caseId: string;
  contentHash: string;
}

export interface ComparedRun {
  id: string;
  startedAt: Date;
  fingerprint: string;
  datasetVersion: string;
  config: RunConfig;
  results: readonly ComparedResult[];
}

export type DeltaReason = 'metric_null' | 'cost_unknown' | 'no_shared_cases';
export type ComparisonWarning = 'dataset_differs' | 'old_has_errors' | 'new_has_errors' | 'no_shared_cases';

/** `delta` = new - old; null, with a reason, when either side is null or unknown (AC-60). */
export interface Delta {
  old: number | null;
  new: number | null;
  delta: number | null;
  reason: DeltaReason | null;
}

export interface Comparison {
  oldId: string;
  newId: string;
  sharedCases: number;
  /** Computed on the shared cases only (AC-57). */
  shared: { recall: Delta; precision: Delta; grounding: Delta; passed: Delta; costUsd: Delta };
  warnings: ComparisonWarning[];
  sameConfiguration: boolean;
  config: ConfigDiff;
}

/** Two timestamps from the same clock must not leave float noise like 0.20000000000000007 in a delta. */
const round = (n: number): number => Math.round(n * 1e9) / 1e9;

function delta(o: number | null, n: number | null, reason: DeltaReason): Delta {
  if (o === null || n === null) return { old: o, new: n, delta: null, reason };
  return { old: o, new: n, delta: round(n - o), reason: null };
}

const noDelta: Delta = { old: null, new: null, delta: null, reason: 'no_shared_cases' };

/** The earlier start is the old run, whatever the order of the arguments; equal starts are told apart by id. */
export function orderByStart<T extends { id: string; startedAt: Date }>(a: T, b: T): { old: T; new: T } {
  const diff = a.startedAt.getTime() - b.startedAt.getTime();
  const aFirst = diff !== 0 ? diff < 0 : a.id <= b.id;
  return aFirst ? { old: a, new: b } : { old: b, new: a };
}

/**
 * Compares two runs of one agent. Shared cases: same id and content hash, `scored` in both (AC-57).
 * Both sides go through `aggregate` over those cases only; a run's own totals come from its summary.
 */
export function compareRuns(a: ComparedRun, b: ComparedRun): Comparison {
  const { old, new: next } = orderByStart(a, b);

  const nextByCase = new Map(next.results.map((r) => [r.caseId, r]));
  const oldShared: ComparedResult[] = [];
  const newShared: ComparedResult[] = [];
  for (const o of old.results) {
    const n = nextByCase.get(o.caseId);
    if (o.status === 'scored' && n && n.status === 'scored' && n.contentHash === o.contentHash) {
      oldShared.push(o);
      newShared.push(n);
    }
  }

  const sharedCases = oldShared.length;
  const warnings: ComparisonWarning[] = [];
  if (old.datasetVersion !== next.datasetVersion) warnings.push('dataset_differs');
  if (old.results.some((r) => r.status === 'error')) warnings.push('old_has_errors');
  if (next.results.some((r) => r.status === 'error')) warnings.push('new_has_errors');
  if (sharedCases === 0) warnings.push('no_shared_cases');

  let shared: Comparison['shared'];
  if (sharedCases === 0) {
    shared = { recall: noDelta, precision: noDelta, grounding: noDelta, passed: noDelta, costUsd: noDelta };
  } else {
    const o = aggregate(oldShared);
    const n = aggregate(newShared);
    const cost = (agg: typeof o) => (agg.costComplete ? agg.costUsd : null);
    shared = {
      recall: delta(o.recall, n.recall, 'metric_null'),
      precision: delta(o.precision, n.precision, 'metric_null'),
      grounding: delta(o.grounding, n.grounding, 'metric_null'),
      passed: delta(o.passed, n.passed, 'metric_null'),
      // A cost that is only a lower bound has no delta; the sums are still shown.
      costUsd:
        cost(o) === null || cost(n) === null
          ? { old: o.costUsd, new: n.costUsd, delta: null, reason: 'cost_unknown' }
          : delta(o.costUsd, n.costUsd, 'cost_unknown'),
    };
  }

  return {
    oldId: old.id,
    newId: next.id,
    sharedCases,
    shared,
    warnings,
    sameConfiguration: old.fingerprint === next.fingerprint,
    config: diffConfig(old.config, next.config),
  };
}
