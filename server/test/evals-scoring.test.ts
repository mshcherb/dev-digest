/**
 * Eval scoring (domain ring): pure scoring of one case, path and range normalisation, the
 * one-to-one matching, and run aggregation. No I/O, no model, no database.
 */
import { describe, it, expect } from 'vitest';
import { normalizePath, normalizeRange, overlaps } from '../src/modules/evals/domain/overlap.js';
import { maximumMatching } from '../src/modules/evals/domain/matching.js';
import { scoreCase } from '../src/modules/evals/domain/scoring.js';
import { aggregate, type CaseOutcome } from '../src/modules/evals/domain/metrics.js';
import {
  finalStatus,
  isUsable,
  nullMetrics,
} from '../src/modules/evals/domain/run-status.js';
import type {
  CaseAnswer,
  Expectation,
  KeptFinding,
} from '../src/modules/evals/domain/types.js';

const exp = (file: string, startLine: number | null, endLine: number | null): Expectation => ({
  file,
  startLine,
  endLine,
});
const kept = (file: string, startLine: number, endLine: number): KeptFinding => ({
  file,
  startLine,
  endLine,
});
const answer = (k: KeptFinding[], droppedCount = 0): CaseAnswer => ({
  kept: k,
  dropped: Array.from({ length: droppedCount }, () => ({
    file: 'x.ts',
    startLine: 1,
    endLine: 1,
    reason: 'lines 1-1 do not intersect any diff hunk',
  })),
});

describe('AC-35: scoring takes only data and does no I/O', () => {
  it('AC-35: scoreCase is synchronous, pure and does not change its input', () => {
    const expectations = Object.freeze([Object.freeze(exp('src/a.ts', 1, 5))]) as Expectation[];
    const ans = Object.freeze({
      kept: Object.freeze([Object.freeze(kept('src/a.ts', 3, 3))]) as KeptFinding[],
      dropped: Object.freeze([]) as never[],
    }) as CaseAnswer;
    const result = scoreCase('must_find', expectations, ans);
    // the result is a plain value, not a promise: scoring is synchronous
    expect(typeof (result as unknown as { then?: unknown }).then).toBe('undefined');
    // scoring a frozen input works and gives the same result twice
    expect(scoreCase('must_find', expectations, ans)).toEqual(result);
  });
});

describe('AC-36: match on file and overlap', () => {
  const e = [exp('src/a.ts', 10, 14)];
  it('AC-36: a finding touching the boundary line matches', () => {
    // the end line of the expectation is inclusive
    expect(scoreCase('must_find', e, answer([kept('src/a.ts', 14, 20)])).matched).toBe(1);
    // the start line of the expectation is inclusive too
    expect(scoreCase('must_find', e, answer([kept('src/a.ts', 1, 10)])).matched).toBe(1);
  });
  it('AC-36: the next line does not match', () => {
    // one line past the range is a miss, there is no tolerance
    expect(scoreCase('must_find', e, answer([kept('src/a.ts', 15, 20)])).matched).toBe(0);
  });
  it('AC-36: another file does not match', () => {
    // same lines in another file are not the expectation
    expect(scoreCase('must_find', e, answer([kept('src/b.ts', 10, 14)])).matched).toBe(0);
  });
});

describe('AC-37: one-to-one maximum matching with stable labels', () => {
  it('AC-37: finds the larger pairing where a greedy choice loses a pair', () => {
    // E0 overlaps F0 and F1, E1 overlaps only F0: greedy E0->F0 would lose E1
    const result = maximumMatching([[0, 1], [0]], 2);
    // both expectations get a finding: E0 moves to F1, E1 takes F0
    expect(result).toEqual([1, 0]);
  });
  it('AC-37: equal solutions keep stored order and the earliest finding', () => {
    // E0 and E1 both overlap F0 and F1: the rule gives E0->F0 and E1->F1, no needless swap
    expect(maximumMatching([[0, 1], [0, 1]], 2)).toEqual([0, 1]);
  });
  it('AC-37: matches a brute-force reference in size and tie-break on fixed inputs', () => {
    const cases: number[][][] = [
      [[0, 1, 2], [0], [1, 2]],
      [[1], [0, 1], [0, 2], [2]],
      [[0, 1], [0, 1], [0, 1]],
      [[], [0, 1], [1]],
      [[2, 3], [0, 3], [3], [0, 1, 2]],
    ];
    for (const cand of cases) {
      const n = 4;
      // reference: the lexicographically smallest assignment (null last-resort ordering: matched first) of maximum size
      let best: (number | null)[] = [];
      let bestSize = -1;
      const rec = (e: number, used: Set<number>, cur: (number | null)[]): void => {
        if (e === cand.length) {
          const size = cur.filter((x) => x !== null).length;
          if (size > bestSize) { bestSize = size; best = [...cur]; }
          return;
        }
        for (const f of cand[e]!) {
          if (used.has(f)) continue;
          used.add(f); cur.push(f); rec(e + 1, used, cur); cur.pop(); used.delete(f);
        }
        cur.push(null); rec(e + 1, used, cur); cur.pop();
      };
      rec(0, new Set(), []);
      // size is the maximum and the first maximum found in preference order is the tie-break
      expect(maximumMatching(cand, n)).toEqual(best);
    }
  });
  it('AC-37: one finding over two expectations matches only one of them', () => {
    const e = [exp('src/a.ts', 1, 5), exp('src/a.ts', 6, 9)];
    const score = scoreCase('must_find', e, answer([kept('src/a.ts', 1, 9)]));
    // one finding can pair with one expectation only
    expect(score.matched).toBe(1);
    // the first expectation in stored order takes it, the other is missed
    expect(score.outcomes).toEqual(['matched', 'missed']);
  });
  it('AC-37: repeated calls give the same labels', () => {
    const e = [exp('src/a.ts', 1, 10), exp('src/a.ts', 5, 6), exp('src/a.ts', 9, 12)];
    const a = answer([kept('src/a.ts', 5, 9), kept('src/a.ts', 2, 3), kept('src/a.ts', 10, 11)]);
    const first = scoreCase('must_find', e, a);
    // the labels of the first call are repeated exactly
    expect(scoreCase('must_find', e, a).labels).toEqual(first.labels);
    // all three expectations are paired
    expect(first.matched).toBe(3);
  });
});

describe('AC-38: must_not_flag violations', () => {
  it('AC-38: one finding over two expectations counts two violations', () => {
    const e = [exp('src/b.ts', 5, 9), exp('src/b.ts', 20, 25)];
    const score = scoreCase('must_not_flag', e, answer([kept('src/b.ts', 8, 21)]));
    // each violated expectation is one false positive
    expect(score.violated).toBe(2);
    // the case does not pass
    expect(score.passed).toBe(false);
  });
  it('AC-38: two findings on one expectation count one violation', () => {
    const e = [exp('src/b.ts', 5, 9)];
    const score = scoreCase('must_not_flag', e, answer([kept('src/b.ts', 5, 5), kept('src/b.ts', 9, 9)]));
    // several findings on the same expectation are still one violation
    expect(score.violated).toBe(1);
  });
  it('AC-38: no overlapping finding is clean and passes', () => {
    const score = scoreCase('must_not_flag', [exp('src/b.ts', 5, 9)], answer([kept('src/b.ts', 10, 12)]));
    // the expectation stays clean, the case passes, the finding is unlabelled
    expect([score.outcomes, score.passed, score.unlabelled]).toEqual([['clean'], true, 1]);
  });
});

describe('AC-39: normalisation of paths and ranges', () => {
  it('AC-39: leading ./ and / and backslashes are normalised, whitespace trimmed', () => {
    // every spelling points to the same file
    expect([' ./src/a.ts ', 'src\\a.ts', '/src/a.ts', '.\\src\\a.ts'].map(normalizePath)).toEqual([
      'src/a.ts',
      'src/a.ts',
      'src/a.ts',
      'src/a.ts',
    ]);
  });
  it('AC-39: a/ prefix is kept and the comparison is case-sensitive', () => {
    // a/x.ts is a real folder, not a diff prefix
    expect(normalizePath('a/x.ts')).not.toBe(normalizePath('x.ts'));
    // upper and lower case are different files
    expect(normalizePath('Src/A.ts')).not.toBe(normalizePath('src/a.ts'));
  });
  it('AC-39: a reversed range is swapped and null lines mean the whole file', () => {
    // the reversed range 14..10 becomes 10..14
    expect(normalizeRange(14, 10)).toEqual({ start: 10, end: 14 });
    // both lines null is the whole file
    expect(normalizeRange(null, null)).toBeNull();
  });
  it('AC-39: ./src/a.ts and a reversed range match in scoring; a whole-file expectation matches any line', () => {
    const e = [exp('src\\a.ts', 14, 10)];
    // the spelling and the reversed range do not prevent the match
    expect(scoreCase('must_find', e, answer([kept('./src/a.ts', 12, 12)])).matched).toBe(1);
    // a whole-file expectation overlaps every finding in that file
    expect(overlaps(exp('src/a.ts', null, null), exp('src/a.ts', 900, 901))).toBe(true);
    // but not a finding in another file
    expect(overlaps(exp('src/a.ts', null, null), exp('src/b.ts', 1, 1))).toBe(false);
  });
});

describe('AC-40: pass rule', () => {
  it('AC-40: a must_find case passes with an unlabelled, a duplicate and a dropped finding', () => {
    const e = [exp('src/a.ts', 10, 14)];
    const score = scoreCase(
      'must_find',
      e,
      answer([kept('src/a.ts', 12, 12), kept('src/a.ts', 13, 13), kept('src/z.ts', 1, 1)], 2),
    );
    // every expectation is matched, extra findings and dropped ones do not change that
    expect(score.passed).toBe(true);
  });
  it('AC-40: a must_find case with one missed expectation does not pass', () => {
    // E2 has no finding
    expect(scoreCase('must_find', [exp('a.ts', 1, 1), exp('a.ts', 9, 9)], answer([kept('a.ts', 1, 1)])).passed).toBe(false);
  });
});

describe('AC-41: labels', () => {
  it('AC-41: matched, duplicate and unlabelled labels follow the answer order', () => {
    const e = [exp('src/a.ts', 10, 14), exp('src/a.ts', 30, 30)];
    const score = scoreCase(
      'must_find',
      e,
      answer([kept('src/a.ts', 12, 18), kept('src/a.ts', 14, 14), kept('src/a.ts', 50, 52)], 1),
    );
    // F1 is matched to E1, F2 is a duplicate of E1, F3 overlaps nothing
    expect(score.labels).toEqual([
      { label: 'matched', expectationIndex: 0 },
      { label: 'duplicate', expectationIndex: 0 },
      { label: 'unlabelled', expectationIndex: null },
    ]);
    // the counts of the case
    expect([score.matched, score.duplicates, score.unlabelled, score.keptCount, score.droppedCount]).toEqual([
      1, 1, 1, 3, 1,
    ]);
  });
  it('AC-41: a violating finding is labelled violation with the expectation', () => {
    const score = scoreCase('must_not_flag', [exp('b.ts', 5, 9)], answer([kept('b.ts', 6, 6)]));
    // the finding is a violation of expectation 0
    expect(score.labels).toEqual([{ label: 'violation', expectationIndex: 0 }]);
  });
});

/** The worked example of the spec. */
function workedExample(): CaseOutcome[] {
  const a = scoreCase(
    'must_find',
    [exp('src/a.ts', 10, 14), exp('src/a.ts', 30, 30)],
    answer([kept('src/a.ts', 12, 18), kept('src/a.ts', 14, 14), kept('src/a.ts', 50, 52)], 1),
  );
  const b = scoreCase('must_not_flag', [exp('src/b.ts', 5, 9), exp('src/b.ts', 20, 25)], answer([kept('src/b.ts', 8, 21)]));
  return [
    { kind: 'must_find', status: 'scored', score: a, tokensIn: 10, tokensOut: 5, costUsd: 0.01 },
    { kind: 'must_not_flag', status: 'scored', score: b, tokensIn: 20, tokensOut: 5, costUsd: 0.02 },
    { kind: 'must_find', status: 'error', score: null, tokensIn: 0, tokensOut: 0, costUsd: 0.005 },
  ];
}

describe('AC-42: run metrics by the formulas', () => {
  it('AC-42: the worked example gives recall 1/2, precision 1/3, grounding 4/5', () => {
    const m = aggregate(workedExample());
    // recall 50 %, precision 33 %, grounding 80 %
    expect([m.recall, m.precision, m.grounding]).toEqual([1 / 2, 1 / 3, 4 / 5]);
    // TP 1 of 2 must_find expectations, FP 2, kept 4, one invalid citation
    expect([m.tp, m.mustFindTotal, m.fp, m.kept, m.dropped]).toEqual([1, 2, 2, 4, 1]);
    // passed 0, scored 2 of 3, one case in error
    expect([m.passed, m.scored, m.errors, m.total]).toEqual([0, 2, 1, 3]);
  });
});

describe('AC-41: duplicate and unlabelled findings stay out of the metrics', () => {
  it('AC-41: recall and precision are equal with and without them', () => {
    const e = [exp('src/a.ts', 10, 14)];
    const clean = scoreCase('must_find', e, answer([kept('src/a.ts', 12, 12)]));
    const noisy = scoreCase('must_find', e, answer([kept('src/a.ts', 12, 12), kept('src/a.ts', 13, 13), kept('src/q.ts', 1, 1)]));
    const toOutcome = (s: typeof clean): CaseOutcome => ({ kind: 'must_find', status: 'scored', score: s, tokensIn: 0, tokensOut: 0, costUsd: null });
    const a = aggregate([toOutcome(clean)]);
    const b = aggregate([toOutcome(noisy)]);
    // recall and precision do not move
    expect([b.recall, b.precision]).toEqual([a.recall, a.precision]);
    // the noise is shown as counts
    expect([b.duplicates, b.unlabelled]).toEqual([1, 1]);
  });
});

describe('AC-43: zero denominator gives null', () => {
  it('AC-43: no findings and no must_find case give null ratios', () => {
    const s = scoreCase('must_not_flag', [exp('b.ts', 1, 2)], answer([]));
    const m = aggregate([{ kind: 'must_not_flag', status: 'scored', score: s, tokensIn: 1, tokensOut: 1, costUsd: null }]);
    // no must_find expectation: recall n/a; no finding at all: grounding n/a; TP+FP is 0: precision 0 / 0 is n/a
    expect([m.recall, m.precision, m.grounding]).toEqual([null, null, null]);
  });
  it('AC-43: an agent that reports nothing has recall 0 and precision n/a', () => {
    const s = scoreCase('must_find', [exp('a.ts', 1, 2)], answer([]));
    const m = aggregate([{ kind: 'must_find', status: 'scored', score: s, tokensIn: 1, tokensOut: 1, costUsd: null }]);
    // recall is a real 0; TP + FP is 0 so precision is n/a, and there is no finding so grounding is n/a
    expect([m.recall, m.precision, m.grounding]).toEqual([0, null, null]);
  });
  it('AC-43: no case at all gives null ratios', () => {
    // empty input has no denominators
    expect(aggregate([]).recall).toBeNull();
  });
});

describe('AC-44: grounding rate and invalid citations', () => {
  it('AC-44: counts kept and dropped findings of scored cases only', () => {
    const scored = scoreCase('must_find', [exp('a.ts', 1, 1)], answer([kept('a.ts', 1, 1)], 3));
    const m = aggregate([
      { kind: 'must_find', status: 'scored', score: scored, tokensIn: 0, tokensOut: 0, costUsd: null },
      { kind: 'must_find', status: 'error', score: null, tokensIn: 0, tokensOut: 0, costUsd: null },
    ]);
    // 1 kept and 3 dropped give 25 %, 3 invalid citations
    expect([m.grounding, m.kept, m.dropped]).toEqual([0.25, 1, 3]);
  });
});

describe('AC-48: final status', () => {
  const ok = (): CaseOutcome => ({ kind: 'must_find', status: 'scored', score: scoreCase('must_find', [exp('a.ts', 1, 1)], answer([])), tokensIn: 0, tokensOut: 0, costUsd: null });
  const bad = (): CaseOutcome => ({ kind: 'must_find', status: 'error', score: null, tokensIn: 0, tokensOut: 0, costUsd: null });
  it('AC-48: no case in error is completed', () => {
    // every case scored
    expect(finalStatus([ok(), ok()])).toEqual({ status: 'completed', failReason: null });
  });
  it('AC-48: some cases in error is completed_with_errors', () => {
    // at least one scored and one in error
    expect(finalStatus([ok(), bad()])).toEqual({ status: 'completed_with_errors', failReason: null });
  });
  it('AC-48: all cases in error is failed with no_case_scored', () => {
    // nothing scored
    expect(finalStatus([bad(), bad()])).toEqual({ status: 'failed', failReason: 'no_case_scored' });
  });
  it('AC-48: only usable runs are full runs that finished with a score', () => {
    // a full completed run is usable
    expect(isUsable({ scope: 'full', status: 'completed' })).toBe(true);
    // a single run is not
    expect(isUsable({ scope: 'single', status: 'completed' })).toBe(false);
    // a failed run is not
    expect(isUsable({ scope: 'full', status: 'failed' })).toBe(false);
  });
});

describe('AC-49: failed run has null metrics', () => {
  it('AC-49: nullMetrics has null ratios and keeps the coverage counts', () => {
    const scoredOne: CaseOutcome = { kind: 'must_find', status: 'scored', score: scoreCase('must_find', [exp('a.ts', 1, 1)], answer([])), tokensIn: 0, tokensOut: 0, costUsd: null };
    const m = nullMetrics([
      scoredOne,
      { kind: 'must_find', status: 'error', score: null, tokensIn: 0, tokensOut: 0, costUsd: null },
      { kind: 'must_find', status: 'pending', score: null, tokensIn: 0, tokensOut: 0, costUsd: null },
    ]);
    // recall, precision and grounding are null
    expect([m.recall, m.precision, m.grounding]).toEqual([null, null, null]);
    // an interrupted run keeps its scored results: total, errors and scored are the real counts
    expect([m.total, m.errors, m.scored]).toEqual([3, 1, 1]);
  });
});

describe('NFR-05: cost is null when unknown', () => {
  const cost = (c: (number | null)[]): CaseOutcome[] =>
    c.map((costUsd) => ({ kind: 'must_find', status: 'error', score: null, tokensIn: 0, tokensOut: 0, costUsd }));
  it('NFR-05: all known costs are summed and complete', () => {
    const m = aggregate(cost([0.25, 0.5]));
    // the sum of known costs, complete
    expect([m.costUsd, m.costComplete]).toEqual([0.75, true]);
  });
  it('NFR-05: part unknown gives the known sum, not complete', () => {
    const m = aggregate(cost([0.25, null]));
    // a lower bound: 0.25 and incomplete
    expect([m.costUsd, m.costComplete]).toEqual([0.25, false]);
  });
  it('NFR-05: all unknown gives null cost', () => {
    const m = aggregate(cost([null, null]));
    // unknown, never $0.00
    expect([m.costUsd, m.costComplete]).toEqual([null, false]);
  });
  it('NFR-05: a real zero stays zero and complete', () => {
    const m = aggregate(cost([0, 0]));
    // known zero is not unknown
    expect([m.costUsd, m.costComplete]).toEqual([0, true]);
  });
  it('NFR-05: tokens are summed and a failed case with 0 tokens adds nothing', () => {
    const m = aggregate(workedExample());
    // tokens of all cases are summed
    expect([m.tokensIn, m.tokensOut]).toEqual([30, 10]);
  });
});
