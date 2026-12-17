import { describe, it, expect } from 'vitest';
import type { Finding, UnifiedDiff } from '@devdigest/shared';
import { buildLineIndex, groundFindings } from '../src/index.js';

/**
 * Grounding must stay cheap whatever numbers the model or a forged hunk header carries (F2, F3).
 * Sizes are moderate on purpose: the old loops took seconds here, not minutes.
 */

function finding(start: number, end: number, file = 'a.ts'): Finding {
  return {
    id: `f-${start}-${end}`,
    severity: 'low',
    category: 'bug',
    title: 't',
    file,
    start_line: start,
    end_line: end,
    rationale: 'r',
  } as Finding;
}

function diffOf(hunks: { newStart: number; newLines: number; newLineNumbers?: number[] }[]): UnifiedDiff {
  return {
    raw: '',
    files: [
      {
        path: 'a.ts',
        additions: 0,
        deletions: 0,
        hunks: hunks.map((h) => ({ file: 'a.ts', oldStart: 1, oldLines: 1, newLineNumbers: [], ...h })),
      },
    ],
  } as UnifiedDiff;
}

describe('groundFindings — range check', () => {
  it('F3: a huge model range is checked without walking it', () => {
    const diff = diffOf([{ newStart: 10, newLines: 3, newLineNumbers: [10, 11, 12] }]);
    const t0 = performance.now();
    // Expected: a range of 2e8 lines that covers line 11 is kept; one past the hunk is dropped.
    const res = groundFindings([finding(1, 200_000_000), finding(100, 200_000_000)], diff);
    expect(res.kept.map((f) => f.start_line)).toEqual([1]);
    expect(res.dropped).toHaveLength(1);
    expect(performance.now() - t0).toBeLessThan(500);
  });

  it('F3: equivalence with the plain loop for small ranges, both orders and both edges', () => {
    const lines = [3, 4, 9];
    const diff = diffOf([{ newStart: 3, newLines: 2, newLineNumbers: [3, 4] }, { newStart: 9, newLines: 1, newLineNumbers: [9] }]);
    for (let a = 0; a <= 12; a++) {
      for (let b = 0; b <= 12; b++) {
        let expected = false;
        for (let n = Math.min(a, b); n <= Math.max(a, b); n++) if (lines.includes(n)) expected = true;
        const kept = groundFindings([finding(a, b)], diff).kept.length === 1;
        expect(kept, `${a}-${b}`).toBe(expected);
      }
    }
  });

  it('F3: an infinite or non-integer bound does not hang and gives the plain-loop answer', () => {
    const diff = diffOf([{ newStart: 3, newLines: 1, newLineNumbers: [3] }]);
    // Expected: 1.5 never lands on a whole line in the plain loop, so it is dropped; NaN is dropped.
    const res = groundFindings([finding(1.5, 5), finding(Number.NaN, 5), finding(3, 3)], diff);
    expect(res.kept.map((f) => f.start_line)).toEqual([3]);
  });
});

describe('groundFindings — bounds at or above 2^53 (G1)', () => {
  it('G1: a range that sits at 2^53 is answered, not walked forever', () => {
    // Expected: three hunk lines, a 3-wide range at 2^53 (where `n++` sticks) touches none of them: dropped.
    const diff = diffOf([{ newStart: 3, newLines: 3, newLineNumbers: [3, 4, 5] }]);
    const res = groundFindings([finding(2 ** 53, 2 ** 53 + 2), finding(4, 4)], diff);
    expect(res.kept.map((f) => f.start_line)).toEqual([4]);
    expect(res.dropped).toHaveLength(1);
  });
});

describe('buildLineIndex — fallback for hunks without new-side lines', () => {
  it('F2/F3: a pure deletion (newLines 0) still covers its one new-side line', () => {
    expect([...buildLineIndex(diffOf([{ newStart: 7, newLines: 0 }])).get('a.ts')!]).toEqual([7]);
  });

  it('F2/F3: a declared range without lines still covers it when it is small', () => {
    expect([...buildLineIndex(diffOf([{ newStart: 5, newLines: 3 }])).get('a.ts')!]).toEqual([5, 6, 7]);
  });

  it('F2: a forged huge count stays bounded', () => {
    const set = buildLineIndex(diffOf([{ newStart: 1, newLines: 3_000_000 }])).get('a.ts')!;
    expect(set.size).toBeLessThanOrEqual(10_000);
  });

  it('F2: a start at 2^53 returns instead of looping forever', () => {
    const set = buildLineIndex(diffOf([{ newStart: 9007199254740992, newLines: 5 }])).get('a.ts')!;
    expect(set.size).toBeLessThanOrEqual(10_000);
  });
});
