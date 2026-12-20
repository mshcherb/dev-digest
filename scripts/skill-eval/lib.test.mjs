import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyMutant, commentBeforeExpect, parseVerdict, quoteFound, regexCheck, splitFrontMatter } from './lib.mjs';

test('applyMutant replaces a text that occurs exactly once, literally', () => {
  assert.deepEqual(applyMutant('if (a < b) {', { find: 'a < b', replace: 'a <= b $&' }), { ok: true, text: 'if (a <= b $&) {' });
});

test('applyMutant refuses a missing or repeated find text', () => {
  assert.equal(applyMutant('x', { find: 'y', replace: 'z' }).ok, false);
  assert.equal(applyMutant('if (t) {} if (t) {}', { find: 'if (t)', replace: 'if (1)' }).ok, false);
});

test('commentBeforeExpect accepts a comment above every expect and a shared comment for a tight group', () => {
  const src = [
    "it('x', () => {",
    '  // the label is "just now" below one minute',
    "  expect(f(1)).toBe('just now');",
    '',
    '  // both fields are copied',
    '  expect(a).toBe(1);',
    '  expect(b).toBe(2);',
    '});',
  ].join('\n');
  assert.deepEqual(commentBeforeExpect(src), { total: 3, missing: [] });
});

test('commentBeforeExpect reports an expect after code without a comment', () => {
  const src = ['  const r = f();', '  expect(r).toBe(1);', '  // ok', '  await expect(', '    g(),', '  ).rejects.toThrow();'].join('\n');
  assert.deepEqual(commentBeforeExpect(src), { total: 2, missing: [2] });
});

test('commentBeforeExpect treats a multi-line expect as one statement', () => {
  const src = ['  // shape of the result', '  expect(r).toEqual({', '    a: 1,', '  });', '  const x = 1;', '  expect(x).toBe(1);'].join('\n');
  assert.deepEqual(commentBeforeExpect(src), { total: 2, missing: [6] });
});

test('regexCheck applies all, any and none', () => {
  const src = 'vi.useFakeTimers();\nvi.setSystemTime(new Date("2026-01-15T12:00:00Z"));';
  assert.deepEqual(regexCheck(src, { all: ['useFakeTimers'], any: ['nope', 'setSystemTime'], none: ['toMatchSnapshot'] }), []);
  assert.equal(regexCheck(src, { none: ['setSystemTime'] }).length, 1);
  assert.equal(regexCheck(src, { any: ['a{9}', 'b{9}'] }).length, 1);
});

test('splitFrontMatter separates the settings block from the prompt', () => {
  assert.deepEqual(splitFrontMatter('---\nweight: 1\n---\n\nbody text\n'), { front: 'weight: 1', body: 'body text' });
});

test('commentBeforeExpect with everyExpect refuses a shared comment and sees an inline expect', () => {
  const src = ['  // both fields are copied', '  expect(a).toBe(1);', '  expect(b).toBe(2);', "  it('x', () => expect(c).toBe(3));"].join('\n');
  assert.deepEqual(commentBeforeExpect(src, { everyExpect: true }), { total: 3, missing: [3, 4] });
});

test('parseVerdict reads fenced JSON and refuses an incomplete verdict', () => {
  assert.equal(parseVerdict('```json\n{"passed": false, "quote": "// check", "reason": "x"}\n```').passed, false);
  assert.equal(parseVerdict('{"passed": "yes", "quote": "a"}'), null);
  assert.equal(parseVerdict('PASS'), null);
});

test('quoteFound refuses an invented or trivial quote', () => {
  const src = '  // the limit is\n  // inclusive';
  assert.equal(quoteFound(src, '// the limit is // inclusive'), true);
  assert.equal(quoteFound(src, '// the limit is exclusive'), false);
  assert.equal(quoteFound(src, '//'), false);
});
