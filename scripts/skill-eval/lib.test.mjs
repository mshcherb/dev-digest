import { test } from 'node:test';
import assert from 'node:assert/strict';
import { commentBeforeExpect, regexCheck, splitFrontMatter } from './lib.mjs';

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
