/** Comparison domain: shared cases, deltas, warnings, configuration and prompt diffs. Pure, no I/O. */
import { describe, it, expect } from 'vitest';
import { compareRuns, orderByStart, type ComparedResult, type ComparedRun } from '../src/modules/evals/domain/comparison.js';
import { diffConfig, type RunConfig } from '../src/modules/evals/domain/config-diff.js';
import { promoteState } from '../src/modules/evals/domain/promote.js';
import { diffLines, LINE_DIFF_MAX_CELLS } from '../src/modules/evals/domain/line-diff.js';
import type { CaseScore } from '../src/modules/evals/domain/types.js';

const T0 = new Date('2026-12-17T10:00:00.000Z');
const T1 = new Date('2026-12-17T11:00:00.000Z');

const score = (over: Partial<CaseScore> = {}): CaseScore => ({
  outcomes: [],
  labels: [],
  expectedCount: 1,
  matched: 1,
  violated: 0,
  duplicates: 0,
  unlabelled: 0,
  keptCount: 1,
  droppedCount: 0,
  passed: true,
  ...over,
});

const res = (caseId: string, over: Partial<ComparedResult> = {}): ComparedResult => ({
  caseId,
  contentHash: 'h-' + caseId,
  kind: 'must_find',
  status: 'scored',
  score: score(),
  tokensIn: 10,
  tokensOut: 5,
  costUsd: 0.01,
  ...over,
});

const config = (over: Partial<RunConfig> = {}): RunConfig => ({
  provider: 'openai',
  model: 'm1',
  strategy: 'single-pass',
  systemPrompt: 'line a\nline b',
  skills: [],
  ...over,
});

const run = (id: string, startedAt: Date, results: ComparedResult[], over: Partial<ComparedRun> = {}): ComparedRun => ({
  id,
  startedAt,
  fingerprint: 'fp',
  datasetVersion: 'ds',
  config: config(),
  results,
  ...over,
});

describe('AC-56: the earlier start is the old run', () => {
  it('AC-56: the order of the arguments does not change which run is old', () => {
    const early = run('early', T0, [res('c1')]);
    const late = run('late', T1, [res('c1')]);

    // the run that started first is old, whichever argument comes first
    expect([compareRuns(early, late), compareRuns(late, early)].map((c) => [c.oldId, c.newId])).toEqual([
      ['early', 'late'],
      ['early', 'late'],
    ]);
  });

  it('AC-56: equal start times are told apart by id, so the answer is stable', () => {
    const a = { id: 'a', startedAt: T0 };
    const b = { id: 'b', startedAt: T0 };

    // with equal starts the smaller id is old in both argument orders
    expect([orderByStart(a, b).old.id, orderByStart(b, a).old.id]).toEqual(['a', 'a']);
  });
});

describe('AC-57: deltas on the shared cases only', () => {
  it('AC-57: an edited case and a case only one run has are not shared', () => {
    const oldRun = run('o', T0, [
      res('same'),
      res('edited', { score: score({ matched: 0, passed: false }) }),
      res('only-old'),
    ]);
    const newRun = run('n', T1, [res('same'), res('edited', { contentHash: 'changed' }), res('only-new')]);

    const c = compareRuns(oldRun, newRun);

    // only the unchanged case scored in both runs is shared
    expect(c.sharedCases).toBe(1);
    // the edited case (passed false before, true now) must not move the delta: passed is 1 and 1 on the shared case
    expect(c.shared.passed).toEqual({ old: 1, new: 1, delta: 0, reason: null });
  });

  it('AC-57: recall, precision, grounding, passed and cost are new minus old', () => {
    const oldRun = run('o', T0, [
      res('c1', { score: score({ matched: 1, expectedCount: 2, keptCount: 1, droppedCount: 1, passed: false }), costUsd: 0.1 }),
      res('c2', { score: score({ matched: 1, expectedCount: 2, keptCount: 1, droppedCount: 1, passed: false }), costUsd: 0.1 }),
    ]);
    const newRun = run('n', T1, [res('c1', { costUsd: 0.05 }), res('c2', { costUsd: 0.05 })]);

    const c = compareRuns(oldRun, newRun);

    // 2/4 recall becomes 2/2, precision 1 stays, grounding 2/4 becomes 2/2, passed 0 becomes 2, cost falls by 0.1
    expect(c.shared).toEqual({
      recall: { old: 0.5, new: 1, delta: 0.5, reason: null },
      precision: { old: 1, new: 1, delta: 0, reason: null },
      grounding: { old: 0.5, new: 1, delta: 0.5, reason: null },
      passed: { old: 0, new: 2, delta: 2, reason: null },
      costUsd: { old: 0.2, new: 0.1, delta: -0.1, reason: null },
    });
  });

  it('AC-57: a case that errored in one run is not shared', () => {
    const oldRun = run('o', T0, [res('c1'), res('c2', { status: 'error', score: null })]);
    const newRun = run('n', T1, [res('c1'), res('c2')]);

    // c2 is scored only in the new run, so one case is shared
    expect(compareRuns(oldRun, newRun).sharedCases).toBe(1);
  });
});

describe('AC-58: warnings', () => {
  it('AC-58: each cause gets its own warning, in a fixed order', () => {
    const oldRun = run('o', T0, [res('c1'), res('c2', { status: 'error', score: null })], { datasetVersion: 'ds1' });
    const newRun = run('n', T1, [res('c1'), res('c2', { status: 'error', score: null })], { datasetVersion: 'ds2' });

    // different datasets and errors on both sides are named; the shared case c1 exists, so no "no shared" warning
    expect(compareRuns(oldRun, newRun).warnings).toEqual(['dataset_differs', 'old_has_errors', 'new_has_errors']);
  });

  it('AC-58: a clean comparison of one dataset has no warning', () => {
    // equal datasets, no errors and a shared case: nothing to warn about
    expect(compareRuns(run('o', T0, [res('c1')]), run('n', T1, [res('c1')])).warnings).toEqual([]);
  });

  it('AC-58: only the new run having errors names the new run', () => {
    const c = compareRuns(run('o', T0, [res('c1')]), run('n', T1, [res('c1'), res('c2', { status: 'error', score: null })]));

    // the error is in the new run alone
    expect(c.warnings).toEqual(['new_has_errors']);
  });
});

describe('AC-59: no shared case', () => {
  it('AC-59: no delta, a reason, and the configuration differences are still there', () => {
    const oldRun = run('o', T0, [res('a')], { config: config({ model: 'm1' }) });
    const newRun = run('n', T1, [res('b')], { config: config({ model: 'm2' }) });

    const c = compareRuns(oldRun, newRun);

    // every delta is empty and says why
    const empty = { old: null, new: null, delta: null, reason: 'no_shared_cases' };
    expect(c.shared).toEqual({ recall: empty, precision: empty, grounding: empty, passed: empty, costUsd: empty });
    // the warning names the cause
    expect(c.warnings).toContain('no_shared_cases');
    // the model change is still reported
    expect(c.config.model).toEqual({ old: 'm1', new: 'm2', changed: true });
  });
});

describe('AC-60: null metrics and unknown cost', () => {
  it('AC-60: a null precision on one side gives no delta for precision only', () => {
    // old: one must_not_flag case with no finding at all -> precision 0/0 = null; new: a must_find hit -> precision 1
    const oldRun = run('o', T0, [res('c1', { kind: 'must_not_flag', score: score({ matched: 0, expectedCount: 0, keptCount: 0 }) })]);
    const newRun = run('n', T1, [res('c1', { kind: 'must_not_flag', score: score({ matched: 0, expectedCount: 0, keptCount: 0, violated: 0 }) })]);
    const nullOld = compareRuns(oldRun, newRun);
    // both sides null: no delta, and the reason is a null metric
    expect(nullOld.shared.precision).toEqual({ old: null, new: null, delta: null, reason: 'metric_null' });

    const mixedOld = run('o', T0, [res('c1', { kind: 'must_not_flag', score: score({ matched: 0, expectedCount: 0, keptCount: 0 }) })]);
    const mixedNew = run('n', T1, [res('c1', { kind: 'must_not_flag', score: score({ matched: 0, expectedCount: 0, keptCount: 1, violated: 1, passed: false }) })]);
    const mixed = compareRuns(mixedOld, mixedNew);
    // old precision is null (0/0), new is 0/1 = 0: the null side blocks the delta but the known value stays visible
    expect(mixed.shared.precision).toEqual({ old: null, new: 0, delta: null, reason: 'metric_null' });
    // a null ratio does not touch the passed count, which still has its delta
    expect(mixed.shared.passed).toEqual({ old: 1, new: 0, delta: -1, reason: null });
  });

  it('AC-60: one unknown case cost removes the cost delta and keeps the lower-bound sums', () => {
    const oldRun = run('o', T0, [res('c1', { costUsd: 0.1 }), res('c2', { costUsd: null })]);
    const newRun = run('n', T1, [res('c1', { costUsd: 0.2 }), res('c2', { costUsd: 0.2 })]);

    // the old sum 0.1 is only a lower bound, so there is no delta
    expect(compareRuns(oldRun, newRun).shared.costUsd).toEqual({ old: 0.1, new: 0.4, delta: null, reason: 'cost_unknown' });
  });

  it('AC-60: all costs unknown gives a null cost and no delta', () => {
    const c = compareRuns(run('o', T0, [res('c1', { costUsd: null })]), run('n', T1, [res('c1', { costUsd: null })]));

    // nothing is known: null sums, no delta, reason cost_unknown
    expect(c.shared.costUsd).toEqual({ old: null, new: null, delta: null, reason: 'cost_unknown' });
  });
});

describe('AC-61: configuration and prompt diff', () => {
  const skill = (id: string, text = 'T ' + id) => ({ id, name: 'Skill ' + id, text });

  it('AC-61: provider, model and strategy changes are flagged, unchanged ones are not', () => {
    const d = diffConfig(config(), config({ provider: 'anthropic', model: 'm2' }));

    // provider and model changed, strategy did not
    expect([d.provider.changed, d.model.changed, d.strategy.changed]).toEqual([true, true, false]);
  });

  it('AC-61: added, removed, reordered and text-changed skills are each named', () => {
    const oldSkills = [skill('a'), skill('b'), skill('c'), skill('d')];
    // a removed; b text changed; d moved before c; e added
    const newSkills = [skill('b', 'new text'), skill('d'), skill('c'), skill('e')];

    const d = diffConfig(config({ skills: oldSkills }), config({ skills: newSkills }));

    // c keeps its place relative to b, so only d counts as moved; results run in new order, removed last
    expect(d.skills).toEqual([
      { id: 'b', name: 'Skill b', change: 'text_changed' },
      { id: 'd', name: 'Skill d', change: 'reordered' },
      { id: 'e', name: 'Skill e', change: 'added' },
      { id: 'a', name: 'Skill a', change: 'removed' },
    ]);
  });

  it('AC-61: moving one skill to the end reports only that skill', () => {
    const d = diffConfig(
      config({ skills: [skill('a'), skill('b'), skill('c')] }),
      config({ skills: [skill('b'), skill('c'), skill('a')] }),
    );

    // a moved; b and c kept their relative order
    expect(d.skills).toEqual([{ id: 'a', name: 'Skill a', change: 'reordered' }]);
  });

  it('AC-61: a skill that moved and changed text is reported as both', () => {
    const d = diffConfig(
      config({ skills: [skill('a'), skill('b'), skill('c')] }),
      config({ skills: [skill('b'), skill('c'), skill('a', 'edited')] }),
    );

    // a moved to the end and its text changed
    expect(d.skills).toEqual([{ id: 'a', name: 'Skill a', change: 'reordered_and_changed' }]);
  });

  it('AC-61: identical skills give no skill change', () => {
    const s = [skill('a'), skill('b')];

    // nothing differs
    expect(diffConfig(config({ skills: s }), config({ skills: s })).skills).toEqual([]);
  });

  it('AC-61: the prompt diff keeps the common lines and marks the changed ones', () => {
    // one line replaced in the middle: same, removed, added, same
    expect(diffLines('a\nb\nc', 'a\nX\nc')).toEqual([
      { kind: 'same', text: 'a' },
      { kind: 'removed', text: 'b' },
      { kind: 'added', text: 'X' },
      { kind: 'same', text: 'c' },
    ]);
  });

  it('AC-61: the diff uses the longest common subsequence, not a position-by-position compare', () => {
    // inserting one line at the start leaves every old line as "same"
    expect(diffLines('a\nb\nc', 'new\na\nb\nc')).toEqual([
      { kind: 'added', text: 'new' },
      { kind: 'same', text: 'a' },
      { kind: 'same', text: 'b' },
      { kind: 'same', text: 'c' },
    ]);
    // a line deleted in the middle of unrelated edits stays aligned
    expect(diffLines('a\nb\nc\nd', 'b\nd\ne')).toEqual([
      { kind: 'removed', text: 'a' },
      { kind: 'same', text: 'b' },
      { kind: 'removed', text: 'c' },
      { kind: 'same', text: 'd' },
      { kind: 'added', text: 'e' },
    ]);
  });

  it('AC-61: an empty prompt on one side makes every line of the other added or removed', () => {
    // no old lines: everything is added
    expect(diffLines('', 'a\nb')).toEqual([
      { kind: 'added', text: 'a' },
      { kind: 'added', text: 'b' },
    ]);
    // identical texts: everything is same
    expect(diffLines('a\nb', 'a\nb').every((l) => l.kind === 'same')).toBe(true);
  });

  it('AC-61: 20 000 changed lines on each side finish in under a second, as all removed then all added', () => {
    const oldText = Array.from({ length: 20_000 }, (_, i) => `old ${i}`).join('\n');
    const newText = Array.from({ length: 20_000 }, (_, i) => `new ${i}`).join('\n');
    const started = performance.now();

    const lines = diffLines(oldText, newText);
    const elapsed = performance.now() - started;

    // the product is far above the cell limit, so no table is built
    expect(20_000 * 20_000).toBeGreaterThan(LINE_DIFF_MAX_CELLS);
    // the huge middle falls back to "all old removed, all new added"
    expect([lines.length, lines[0], lines[20_000], lines[39_999]]).toEqual([
      40_000,
      { kind: 'removed', text: 'old 0' },
      { kind: 'added', text: 'new 0' },
      { kind: 'added', text: 'new 19999' },
    ]);
    // the fallback is fast
    expect(elapsed).toBeLessThan(1000);
  });

  it('AC-61: a middle of exactly the cell limit is compared exactly, one line more falls back', () => {
    // both ends differ, so the cut head and tail are empty and the middle is the whole text
    const text = (prefix: string, n: number) => [`${prefix}first`, ...Array.from({ length: n - 2 }, (_, i) => `m${i}`), `${prefix}last`].join('\n');
    const exact = diffLines(text('o', 2000), text('n', 2000));
    const fallback = diffLines(text('o', 2001), text('n', 2000));

    // 2000 x 2000 = 4 000 000 cells is allowed: the 1998 shared middle lines stay "same"
    expect(exact.filter((l) => l.kind === 'same')).toHaveLength(1998);
    // 2001 x 2000 is above the limit: no line is "same"
    expect(fallback.filter((l) => l.kind === 'same')).toHaveLength(0);
  });

  it('AC-61: common head and tail are cut, so a one-line change in huge texts stays exact', () => {
    const body = Array.from({ length: 30_000 }, (_, i) => `l${i}`);
    const d = diffLines(body.join('\n'), [...body.slice(0, 15_000), 'CHANGED', ...body.slice(15_001)].join('\n'));

    // only the one changed line differs; the 29 999 others are same although the texts are 30 000 lines long
    expect(d.filter((l) => l.kind !== 'same')).toEqual([
      { kind: 'removed', text: 'l15000' },
      { kind: 'added', text: 'CHANGED' },
    ]);
  });
});

describe('AC-62: same configuration', () => {
  it('AC-62: equal fingerprints are the same configuration, different ones are not', () => {
    const same = compareRuns(run('o', T0, [res('c1')]), run('n', T1, [res('c1')]));
    const other = compareRuns(run('o', T0, [res('c1')]), run('n', T1, [res('c1')], { fingerprint: 'fp2' }));

    // the fingerprint decides, not the individual fields
    expect([same.sameConfiguration, other.sameConfiguration]).toEqual([true, false]);
  });
});

describe('AC-88: promote availability', () => {
  const sk = (id: string, name: string, text = `text ${id}`) => ({ id, name, text });

  it('AC-88: the four values of the agent now make Promote unavailable (already_current)', () => {
    const state = promoteState(config({ skills: [sk('s1', 'one')] }), config({ skills: [sk('s2', 'two')] }));

    // skills are not one of the four values: they differ, yet the run is already current
    expect(state).toEqual({ available: false, reason: 'already_current', skillsNotRestored: [] });
  });

  it.each([
    ['provider', { provider: 'anthropic' }],
    ['model', { model: 'm2' }],
    ['strategy', { strategy: 'map-reduce' }],
    ['system prompt', { systemPrompt: 'line a\nline c' }],
  ])('AC-88: a different %s keeps Promote available', (_label, over) => {
    const state = promoteState(config(), config(over));

    // each of the four values alone is enough to promote
    expect(state).toEqual({ available: true, reason: null, skillsNotRestored: [] });
  });

  it('AC-88: a deleted agent makes Promote unavailable (agent_deleted) without failing', () => {
    // no current configuration: the comparison itself must not throw
    expect(promoteState(config(), null)).toEqual({ available: false, reason: 'agent_deleted', skillsNotRestored: [] });
  });

  it('AC-88: the skills that differ are named: added, removed, edited, disabled; no text', () => {
    const run = config({ systemPrompt: 'old', skills: [sk('a', 'kept'), sk('b', 'edited'), sk('c', 'gone'), sk('d', 'disabled')] });
    // now: `d` is disabled (so not in the enabled list), `c` is unlinked, `e` is new, `b` has other text
    const now = config({ systemPrompt: 'new', skills: [sk('a', 'kept'), sk('b', 'edited', 'other'), sk('e', 'fresh')] });

    const state = promoteState(run, now);

    // names only, each differing skill once; the unchanged one is not named
    expect(state.available).toBe(true);
    expect([...state.skillsNotRestored].sort()).toEqual(['disabled', 'edited', 'fresh', 'gone']);
    expect(JSON.stringify(state)).not.toContain('text ');
  });
});
