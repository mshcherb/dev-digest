import { maximumMatching } from './matching.js';
import { overlaps } from './overlap.js';
import type { CaseAnswer, CaseKind, CaseScore, Expectation, ExpectationOutcome, LabelledFinding } from './types.js';

/**
 * Pure scoring of one case (spec "Scoring rules" 1-8). Only kept findings count. No I/O, no model.
 * `must_find`: one-to-one maximum matching; `must_not_flag`: an expectation is violated by any overlapping finding.
 */
export function scoreCase(kind: CaseKind, expectations: readonly Expectation[], answer: CaseAnswer): CaseScore {
  const kept = answer.kept;
  const overlapsOf = expectations.map((e) =>
    kept.flatMap((f, i) => (overlaps(e, f) ? [i] : [])),
  );

  const outcomes: ExpectationOutcome[] = [];
  const labels: LabelledFinding[] = kept.map(() => ({ label: 'unlabelled', expectationIndex: null }));
  let matched = 0;
  let violated = 0;

  if (kind === 'must_find') {
    const pairs = maximumMatching(overlapsOf, kept.length);
    pairs.forEach((f, e) => {
      outcomes.push(f === null ? 'missed' : 'matched');
      if (f !== null) {
        matched++;
        labels[f] = { label: 'matched', expectationIndex: e };
      }
    });
    // Overlapping a case expectation without a pair of its own: shown, never counted.
    kept.forEach((_, f) => {
      if (labels[f]?.label === 'matched') return;
      const first = overlapsOf.findIndex((list) => list.includes(f));
      if (first >= 0) labels[f] = { label: 'duplicate', expectationIndex: first };
    });
  } else {
    overlapsOf.forEach((list, e) => {
      if (list.length > 0) {
        violated++;
        outcomes.push('violated');
      } else {
        outcomes.push('clean');
      }
    });
    kept.forEach((_, f) => {
      const first = overlapsOf.findIndex((list) => list.includes(f));
      if (first >= 0) labels[f] = { label: 'violation', expectationIndex: first };
    });
  }

  return {
    outcomes,
    labels,
    expectedCount: expectations.length,
    matched,
    violated,
    duplicates: labels.filter((l) => l.label === 'duplicate').length,
    unlabelled: labels.filter((l) => l.label === 'unlabelled').length,
    keptCount: kept.length,
    droppedCount: answer.dropped.length,
    passed: kind === 'must_find' ? matched === expectations.length : violated === 0,
  };
}
