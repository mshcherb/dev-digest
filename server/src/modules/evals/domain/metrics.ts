import type { CaseKind, CaseScore } from './types.js';

/** What the run keeps per case; `score` is set only for `scored`. Tokens are 0 (not null) when nothing was read. */
export interface CaseOutcome {
  kind: CaseKind;
  status: 'pending' | 'scored' | 'error';
  score: CaseScore | null;
  tokensIn: number;
  tokensOut: number;
  /** null = unknown */
  costUsd: number | null;
}

export interface RunMetrics {
  recall: number | null;
  precision: number | null;
  grounding: number | null;
  tp: number;
  mustFindTotal: number;
  fp: number;
  kept: number;
  dropped: number;
  duplicates: number;
  unlabelled: number;
  passed: number;
  scored: number;
  errors: number;
  total: number;
}

export interface RunAggregate extends RunMetrics {
  tokensIn: number;
  tokensOut: number;
  /** Sum of the known case costs; null when none is known. */
  costUsd: number | null;
  /** False when any finished case has an unknown cost (the sum is then a lower bound). */
  costComplete: boolean;
}

const ratio = (num: number, den: number): number | null => (den === 0 ? null : num / den);

/** Micro aggregation over the scored cases (spec formulas). Errors and pending cases enter no metric. */
export function aggregate(results: readonly CaseOutcome[]): RunAggregate {
  let tp = 0;
  let mustFindTotal = 0;
  let fp = 0;
  let kept = 0;
  let dropped = 0;
  let duplicates = 0;
  let unlabelled = 0;
  let passed = 0;
  let scored = 0;
  let errors = 0;
  let tokensIn = 0;
  let tokensOut = 0;
  let costSum = 0;
  let costKnown = 0;
  let costUnknown = 0;

  for (const r of results) {
    tokensIn += r.tokensIn;
    tokensOut += r.tokensOut;
    if (r.status !== 'pending') {
      if (r.costUsd === null) costUnknown++;
      else {
        costKnown++;
        costSum += r.costUsd;
      }
    }
    if (r.status === 'error') errors++;
    if (r.status !== 'scored' || r.score === null) continue;
    scored++;
    const s = r.score;
    if (s.passed) passed++;
    kept += s.keptCount;
    dropped += s.droppedCount;
    duplicates += s.duplicates;
    unlabelled += s.unlabelled;
    if (r.kind === 'must_find') {
      tp += s.matched;
      mustFindTotal += s.expectedCount;
    } else {
      fp += s.violated;
    }
  }

  return {
    recall: ratio(tp, mustFindTotal),
    precision: ratio(tp, tp + fp),
    grounding: ratio(kept, kept + dropped),
    tp,
    mustFindTotal,
    fp,
    kept,
    dropped,
    duplicates,
    unlabelled,
    passed,
    scored,
    errors,
    total: results.length,
    tokensIn,
    tokensOut,
    costUsd: costKnown === 0 ? null : costSum,
    costComplete: costUnknown === 0 && costKnown > 0,
  };
}
