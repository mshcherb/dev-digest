import { describe, it, expect } from 'vitest';
import type { AnswerRisk, BriefAnswer, FocusItem } from '../src/modules/brief/domain/brief.js';
import { parseFileRef } from '../src/modules/brief/domain/file-ref.js';
import {
  blastGroundingOf,
  groundAnswer,
  toBriefRisks,
  type GroundingContext,
} from '../src/modules/brief/domain/grounding.js';
import { hunkNewLines } from '../src/modules/brief/domain/hunks.js';

// New side: hunk 1 covers 10..13 (10 context, 11 added, 12 added, 13 context), hunk 2 covers 40..41.
const PATCH = [
  '@@ -10,3 +10,4 @@ fn',
  ' ctx',
  '+added one',
  '+added two',
  '-removed',
  ' ctx2',
  '@@ -40,1 +41,1 @@',
  '-old',
  '+new',
].join('\n');

const ctx: GroundingContext = {
  prFiles: [
    { path: 'src/a.ts', patch: PATCH },
    { path: 'img/logo.png', patch: null },
  ],
  blast: blastGroundingOf(
    ['src/b.ts'],
    [
      { file: 'src/caller.ts', line: 7 },
      { file: 'src/b.ts', line: 3 },
    ],
  ),
};

const risk = (fileRefs: string[], title = 'r'): AnswerRisk => ({
  kind: 'k',
  title,
  explanation: 'e',
  severity: 'high',
  fileRefs,
});
const focus = (file: string, line: number | null): FocusItem => ({ file, line, reason: 'why' });
const answer = (risks: AnswerRisk[], reviewFocus: FocusItem[]): BriefAnswer => ({
  summary: 's',
  risks,
  reviewFocus,
});

describe('hunkNewLines', () => {
  it('collects added and context lines on the new side only', () => {
    expect([...hunkNewLines(PATCH)]).toEqual([10, 11, 12, 13, 41]);
  });

  it('is empty without a patch and treats a "--" removed line as a body line', () => {
    expect(hunkNewLines(null).size).toBe(0);
    expect([...hunkNewLines('@@ -1,2 +1,1 @@\n--- gone\n+kept')]).toEqual([1]);
  });
});

describe('brief grounding', () => {
  it('AC-54: invented, PR and blast-only paths', () => {
    const out = groundAnswer(
      answer([], [focus('src/nope.ts', 1), focus('src/a.ts', 11), focus('src/b.ts', null)]),
      ctx,
    );
    expect(out.reviewFocus.map((i) => i.file)).toEqual(['src/a.ts', 'src/b.ts']);
  });

  it('AC-54: paths compare exactly, no trimming of the case or a prefix', () => {
    const out = groundAnswer(answer([], [focus('SRC/a.ts', 11), focus('./src/a.ts', 11)]), ctx);
    expect(out.reviewFocus).toEqual([]);
  });

  it('AC-55: hunk line kept, outside line and null dropped', () => {
    const out = groundAnswer(
      answer([], [focus('src/a.ts', 12), focus('src/a.ts', 25), focus('src/a.ts', null)]),
      ctx,
    );
    expect(out.reviewFocus).toEqual([focus('src/a.ts', 12)]);
    expect(out.dropped.reviewFocus).toBe(2);
  });

  it('AC-56: an item on a file without a patch is kept with line null', () => {
    const out = groundAnswer(answer([], [focus('img/logo.png', 5)]), ctx);
    expect(out.reviewFocus).toEqual([focus('img/logo.png', null)]);
  });

  it('AC-57: blast-only item keeps a caller line and loses another line', () => {
    const out = groundAnswer(
      answer([], [focus('src/caller.ts', 7), focus('src/caller.ts', 8), focus('src/b.ts', 3)]),
      ctx,
    );
    expect(out.reviewFocus).toEqual([
      focus('src/caller.ts', 7),
      focus('src/caller.ts', null),
      focus('src/b.ts', 3),
    ]);
  });

  it('AC-57: a PR file that is also a blast file follows the PR rules', () => {
    const both: GroundingContext = {
      prFiles: ctx.prFiles,
      blast: blastGroundingOf([], [{ file: 'src/a.ts', line: 99 }]),
    };
    const out = groundAnswer(answer([], [focus('src/a.ts', 99)]), both);
    expect(out.reviewFocus).toEqual([]);
  });

  it('AC-58: parseFileRef reads the three forms', () => {
    expect(parseFileRef('src/a.ts')).toEqual({ path: 'src/a.ts', line: null, end: null });
    expect(parseFileRef('src/a.ts:12')).toEqual({ path: 'src/a.ts', line: 12, end: null });
    expect(parseFileRef('src/a.ts:12-20')).toEqual({ path: 'src/a.ts', line: 12, end: 20 });
    expect(parseFileRef('src/a.ts:x')).toEqual({ path: 'src/a.ts:x', line: null, end: null });
  });

  it('AC-59: a risk with one invented and one valid reference keeps the valid one', () => {
    const out = groundAnswer(answer([risk(['src/ghost.ts:3', 'src/a.ts:11'])], []), ctx);
    expect(out.risks[0]?.fileRefs).toEqual(['src/a.ts:11']);
  });

  it('AC-60: range with one hunk line kept whole, range with none reduced, blast-only line rule', () => {
    const out = groundAnswer(
      answer(
        [
          risk([
            'src/a.ts:9-10', // 10 is a hunk line: whole
            'src/a.ts:20-30', // none: path only
            'src/a.ts:11', // hunk line
            'src/a.ts:99', // not a hunk line
            'src/caller.ts:7', // caller line
            'src/caller.ts:8', // not a caller line
            'img/logo.png:4', // no patch: path only
          ]),
        ],
        [],
      ),
      ctx,
    );
    expect(out.risks[0]?.fileRefs).toEqual([
      'src/a.ts:9-10',
      'src/a.ts',
      'src/a.ts:11',
      'src/a.ts',
      'src/caller.ts:7',
      'src/caller.ts',
      'img/logo.png',
    ]);
  });

  it('AC-61: a risk whose only reference is invented is dropped', () => {
    const out = groundAnswer(answer([risk(['src/ghost.ts']), risk(['src/a.ts'], 'kept')], []), ctx);
    expect(out.risks.map((r) => r.title)).toEqual(['kept']);
    expect(out.dropped.risks).toBe(1);
  });

  it('AC-62: 9 risks and 12 items → 6 and 8', () => {
    const risks = Array.from({ length: 9 }, (_, i) => risk(['src/a.ts'], `r${i}`));
    const items = Array.from({ length: 12 }, (_, i) => ({ ...focus('src/a.ts', 11), reason: `f${i}` }));
    const out = groundAnswer(answer(risks, items), ctx);
    expect(out.risks.map((r) => r.title)).toEqual(['r0', 'r1', 'r2', 'r3', 'r4', 'r5']);
    expect(out.reviewFocus.map((i) => i.reason)).toEqual(['f0', 'f1', 'f2', 'f3', 'f4', 'f5', 'f6', 'f7']);
    expect(out.dropped).toEqual({ risks: 3, reviewFocus: 4 });
  });

  it('AC-26: flat risks become the Risks wrapper', () => {
    const flat = [risk(['src/a.ts'])];
    expect(toBriefRisks(flat)).toEqual({ risks: flat });
  });
});
