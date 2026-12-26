import { describe, it, expect } from 'vitest';
import {
  buildFindingGroups,
  clusterByLocation,
  jaccard,
  titleWords,
  type GroupableFinding,
} from '../src/modules/reviews/domain/finding-grouping.js';

let seq = 0;
const f = (over: Partial<GroupableFinding> & { id: string }): GroupableFinding => ({
  runId: 'run-1',
  runOrder: 0,
  file: 'a.ts',
  startLine: 1,
  endLine: 1,
  severity: 'WARNING',
  category: `cat-${seq++}`,
  title: `unrelated title ${over.id}`,
  confidence: 0.5,
  ...over,
});

const shuffle = <T>(xs: T[], seed: number): T[] => {
  const out = [...xs];
  let s = seed;
  for (let i = out.length - 1; i > 0; i -= 1) {
    s = (s * 1103515245 + 12345) & 0x7fffffff;
    const j = s % (i + 1);
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
};

describe('location clusters', () => {
  it('AC-17: 10-12, 12-20 and 19-25 on one file form one cluster', () => {
    const clusters = clusterByLocation([
      f({ id: 'a', startLine: 10, endLine: 12 }),
      f({ id: 'c', startLine: 19, endLine: 25 }),
      f({ id: 'b', startLine: 12, endLine: 20 }),
    ]);
    // the chain merges transitively, and the cluster spans 10-25
    expect(clusters.map((c) => [c.startLine, c.endLine, c.findings.map((x) => x.id)])).toEqual([
      [10, 25, ['a', 'b', 'c']],
    ]);
  });

  it('AC-17: the same lines on another file do not join (EC-8, EC-9)', () => {
    const clusters = clusterByLocation([
      f({ id: 'a', file: 'a.ts', startLine: 5, endLine: 9 }),
      f({ id: 'b', file: 'b.ts', startLine: 5, endLine: 9 }),
    ]);
    // one cluster per file
    expect(clusters.map((c) => c.file)).toEqual(['a.ts', 'b.ts']);
  });

  it('AC-17: ranges that touch only by neighbouring lines stay apart; a shared line joins', () => {
    const apart = clusterByLocation([f({ id: 'a', startLine: 1, endLine: 5 }), f({ id: 'b', startLine: 6, endLine: 8 })]);
    const joined = clusterByLocation([f({ id: 'a', startLine: 1, endLine: 5 }), f({ id: 'b', startLine: 5, endLine: 8 })]);
    // ranges are inclusive: 5 and 6 do not overlap, 5 and 5 do
    expect([apart.length, joined.length]).toEqual([2, 1]);
  });
});

describe('title similarity', () => {
  it('AC-18: words are lowercased and split on anything but letters and digits', () => {
    // punctuation and case do not matter, other scripts count as letters
    expect([...titleWords('SQL-Injection, in "login"! Привіт')].sort()).toEqual(['in', 'injection', 'login', 'sql', 'привіт']);
  });

  it('AC-18: Jaccard is shared words over all distinct words', () => {
    // 3 shared of 8 distinct words
    expect(jaccard(titleWords('a b c d e f g'), titleWords('a b c x'))).toBeCloseTo(3 / 8, 10);
  });

  it('AC-18: empty word sets have similarity 0, not NaN', () => {
    // two titles without words are not similar
    expect(jaccard(titleWords('!!!'), titleWords('---'))).toBe(0);
  });
});

describe('duplicate groups', () => {
  const run = (n: number) => ({ runId: `run-${n}`, runOrder: n });

  it('AC-18: a title similarity of exactly 0.3 joins, just below does not', () => {
    // 3 shared words of 10 = 0.3 (joins); 3 of 11 = 0.27 (does not)
    const at = buildFindingGroups([
      f({ id: 'a', ...run(0), category: 'x', severity: 'WARNING', title: 'a b c d e f g h' }),
      f({ id: 'b', ...run(1), category: 'y', severity: 'CRITICAL', title: 'a b c i j' }),
    ]);
    const below = buildFindingGroups([
      f({ id: 'a', ...run(0), category: 'x', severity: 'WARNING', title: 'a b c d e f g h' }),
      f({ id: 'b', ...run(1), category: 'y', severity: 'CRITICAL', title: 'a b c i j k' }),
    ]);
    // 3/10 joins, 3/11 stays two single findings (no group is reported for a lone finding)
    expect([at.length, below.length]).toEqual([1, 0]);
  });

  it('AC-18: the same category and severity join with unrelated titles', () => {
    const groups = buildFindingGroups([
      f({ id: 'a', ...run(0), category: 'security', severity: 'CRITICAL', title: 'alpha' }),
      f({ id: 'b', ...run(1), category: 'security', severity: 'CRITICAL', title: 'omega' }),
    ]);
    // one group of both
    expect(groups.map((g) => g.members.map((m) => m.id))).toEqual([['a', 'b']]);
  });

  it('AC-18: a chain a~b, b~c puts a and c in one group', () => {
    const groups = buildFindingGroups([
      f({ id: 'a', ...run(0), category: 'x', severity: 'WARNING', title: 'one two' }),
      f({ id: 'b', ...run(1), category: 'y', severity: 'SUGGESTION', title: 'two three' }),
      f({ id: 'c', ...run(2), category: 'z', severity: 'CRITICAL', title: 'three four' }),
    ]);
    // a-b share "two" (1/3), b-c share "three" (1/3), a-c share nothing; all land in one group
    expect(groups.map((g) => g.members.map((m) => m.id))).toEqual([['a', 'b', 'c']]);
  });

  it('AC-18: different clusters never share a group', () => {
    const groups = buildFindingGroups([
      f({ id: 'a', ...run(0), file: 'a.ts', startLine: 1, endLine: 2, category: 'q', severity: 'WARNING', title: 'same' }),
      f({ id: 'b', ...run(1), file: 'a.ts', startLine: 50, endLine: 52, category: 'q', severity: 'WARNING', title: 'same' }),
    ]);
    // identical titles, category and severity, but far apart
    expect(groups).toEqual([]);
  });

  it('AC-19: the representative is the highest severity, then confidence, then earliest run, then lowest id', () => {
    const base = { category: 'same', title: 'same title' };
    const severity = buildFindingGroups([
      f({ id: 'w', ...run(0), ...base, severity: 'WARNING', confidence: 0.99 }),
      f({ id: 'c', ...run(1), ...base, severity: 'CRITICAL', confidence: 0.1 }),
    ]);
    const confidence = buildFindingGroups([
      f({ id: 'a', ...run(0), ...base, confidence: 0.4 }),
      f({ id: 'b', ...run(1), ...base, confidence: 0.9 }),
    ]);
    const order = buildFindingGroups([
      f({ id: 'z', ...run(0), ...base, confidence: 0.5 }),
      f({ id: 'a', ...run(1), ...base, confidence: 0.5 }),
    ]);
    const id = buildFindingGroups([
      f({ id: 'b', ...run(0), ...base, confidence: 0.5 }),
      f({ id: 'a', ...run(0), ...base, confidence: 0.5 }),
    ]);
    // severity beats confidence; confidence beats run order; run order beats id; then the lowest id
    expect([severity, confidence, order, id].map((g) => g[0]!.representativeId)).toEqual(['c', 'b', 'z', 'a']);
  });

  it('AC-19: the group carries every member, the highest severity and the representative title', () => {
    const [group] = buildFindingGroups([
      f({ id: 'a', ...run(0), startLine: 3, endLine: 5, category: 'k', severity: 'WARNING', title: 'low one' }),
      f({ id: 'b', ...run(1), startLine: 4, endLine: 9, category: 'k', severity: 'WARNING', title: 'other' }),
      f({ id: 'c', ...run(2), startLine: 4, endLine: 6, category: 'j', severity: 'CRITICAL', title: 'low one' }),
    ]);
    // members are all three in (file, start, end) order, the span is 3-9, severity is the highest, id derives from the representative
    expect({
      ids: group!.members.map((m) => m.id),
      span: [group!.startLine, group!.endLine],
      severity: group!.severity,
      title: group!.title,
      id: group!.id,
    }).toEqual({ ids: ['a', 'c', 'b'], span: [3, 9], severity: 'CRITICAL', title: 'low one', id: 'g-c' });
  });

  it('AC-20 / NFR-04: shuffled and repeated input gives a deep-equal result and an equal JSON', () => {
    const input = [
      f({ id: 'a', ...run(0), startLine: 10, endLine: 12, category: 'k', severity: 'WARNING', title: 'x y' }),
      f({ id: 'b', ...run(1), startLine: 12, endLine: 20, category: 'k', severity: 'WARNING', title: 'p q' }),
      f({ id: 'c', ...run(2), startLine: 19, endLine: 25, category: 'm', severity: 'CRITICAL', title: 'x z' }),
      f({ id: 'd', ...run(0), file: 'b.ts', startLine: 1, endLine: 1, category: 'k', severity: 'WARNING', title: 'x' }),
      f({ id: 'e', ...run(1), file: 'b.ts', startLine: 1, endLine: 1, category: 'k', severity: 'WARNING', title: 'y' }),
    ];
    const reference = buildFindingGroups(input);
    for (const seed of [1, 2, 3, 4, 5]) {
      const again = buildFindingGroups(shuffle(input, seed));
      // same groups, members and representatives in any input order
      expect(again).toEqual(reference);
      // and byte-identical when serialized
      expect(JSON.stringify(again)).toBe(JSON.stringify(reference));
    }
  });
});
