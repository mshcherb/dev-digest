/**
 * Eval diff inspector (infrastructure): the exact section of one file in a unified diff, and the
 * files with their hunk lines. Pure text in, text out: no clone, no database.
 */
import { describe, it, expect } from 'vitest';
import { ParsedDiffInspector } from '../src/modules/evals/infrastructure/parsed-diff.inspector.js';
import { Sha256Hasher } from '../src/modules/evals/infrastructure/sha256.hasher.js';

const section = (path: string, body: string): string =>
  `diff --git a/${path} b/${path}\nindex 111..222 100644\n--- a/${path}\n+++ b/${path}\n${body}`;

const A_TS = section('a.ts', '@@ -1,2 +1,3 @@\n keep\n+added in a.ts\n tail\n');
const A_TSX = section('a.tsx', '@@ -5,1 +5,2 @@\n ctx\n+added in a.tsx\n');
const SRC_A_TS = section('src/a.ts', '@@ -10,1 +10,2 @@\n ctx\n+added in src/a.ts\n');

const inspector = new ParsedDiffInspector();

function permutations<T>(xs: T[]): T[][] {
  if (xs.length <= 1) return [xs];
  return xs.flatMap((x, i) => permutations([...xs.slice(0, i), ...xs.slice(i + 1)]).map((p) => [x, ...p]));
}

describe('sectionFor', () => {
  it('AC-07: a.ts, a.tsx and src/a.ts each return only their own section, in any order', () => {
    // A substring match would give `a.ts` the section of `a.tsx` too.
    for (const order of permutations([A_TS, A_TSX, SRC_A_TS])) {
      const raw = order.join('');
      expect(inspector.sectionFor(raw, 'a.ts')).toBe(A_TS.replace(/\n$/, ''));
      expect(inspector.sectionFor(raw, 'a.tsx')).toBe(A_TSX.replace(/\n$/, ''));
      expect(inspector.sectionFor(raw, 'src/a.ts')).toBe(SRC_A_TS.replace(/\n$/, ''));
    }
  });

  it('AC-07: the section holds no line of another file', () => {
    const s = inspector.sectionFor(A_TS + A_TSX + SRC_A_TS, 'a.ts')!;
    expect(s).toContain('added in a.ts');
    expect(s).not.toContain('a.tsx');
    expect(s).not.toContain('src/a.ts');
  });

  it('AC-07: only one trailing newline is dropped', () => {
    expect(inspector.sectionFor(A_TS + '\n', 'a.ts')).toBe(A_TS);
    expect(inspector.sectionFor(A_TS, 'a.ts')!.endsWith('\n')).toBe(false);
  });

  it('AC-08: an unknown path gives null, never the whole diff', () => {
    expect(inspector.sectionFor(A_TS + A_TSX, 'b.ts')).toBeNull();
    expect(inspector.sectionFor(A_TS + A_TSX, 'a')).toBeNull();
    expect(inspector.sectionFor(A_TS + A_TSX, 'A.ts')).toBeNull();
    expect(inspector.sectionFor('', 'a.ts')).toBeNull();
  });

  it('AC-08: a binary file and a rename without hunks give null', () => {
    const binary = 'diff --git a/logo.png b/logo.png\nindex 1..2 100644\nBinary files a/logo.png and b/logo.png differ\n';
    const rename = 'diff --git a/old.ts b/new.ts\nsimilarity index 100%\nrename from old.ts\nrename to new.ts\n';
    const raw = A_TS + binary + rename;
    expect(inspector.sectionFor(raw, 'logo.png')).toBeNull();
    expect(inspector.sectionFor(raw, 'new.ts')).toBeNull();
    expect(inspector.sectionFor(raw, 'old.ts')).toBeNull();
    // The neighbours are still found.
    expect(inspector.sectionFor(raw, 'a.ts')).not.toBeNull();
  });

  it('AC-08: a deleted file (+++ /dev/null) gives null', () => {
    const deleted = 'diff --git a/gone.ts b/gone.ts\n--- a/gone.ts\n+++ /dev/null\n@@ -1,1 +0,0 @@\n-bye\n';
    expect(inspector.sectionFor(deleted, 'gone.ts')).toBeNull();
    expect(inspector.sectionFor(deleted, '/dev/null')).toBeNull();
  });

  it('AC-07: the path is the first +++ line before the first hunk, not a later +++ in the body', () => {
    const tricky = section('a.ts', '@@ -1,1 +1,2 @@\n ctx\n+added\n');
    expect(inspector.sectionFor(tricky, 'a.ts')).not.toBeNull();
    const headerOnlyInBody = 'diff --git a/x.ts b/x.ts\n@@ -1,1 +1,2 @@\n ctx\n+++ b/a.ts\n';
    expect(inspector.sectionFor(headerOnlyInBody, 'a.ts')).toBeNull();
  });
});

describe('files', () => {
  it('AC-19: lists each file with its new-side hunk lines', () => {
    const files = inspector.files(A_TS + A_TSX);
    expect(files.map((f) => f.path)).toEqual(['a.ts', 'a.tsx']);
    // a.ts hunk starts at 1: context 1, added 2, context 3.
    expect([...files[0]!.lines].sort((x, y) => x - y)).toEqual([1, 2, 3]);
    expect([...files[1]!.lines].sort((x, y) => x - y)).toEqual([5, 6]);
  });

  it('AC-07: the parsed lines of a frozen section equal those of the same file in the whole diff', () => {
    const raw = A_TS + A_TSX + SRC_A_TS;
    for (const path of ['a.ts', 'a.tsx', 'src/a.ts']) {
      const frozen = inspector.files(inspector.sectionFor(raw, path)!);
      const whole = inspector.files(raw).find((f) => f.path === path)!;
      expect(frozen).toHaveLength(1);
      expect([...frozen[0]!.lines].sort((x, y) => x - y)).toEqual([...whole.lines].sort((x, y) => x - y));
    }
  });

  it('AC-19: the empty text after the final newline is not a hunk line', () => {
    // The parser would count it as a context line, so a range one past the diff would look valid.
    const lines = inspector.files(A_TS)[0]!.lines;
    expect(lines.has(4)).toBe(false);
    expect(inspector.files(A_TS.replace(/\n$/, ''))[0]!.lines).toEqual(lines);
  });

  it('G2: a file with forged hunk headers is flagged and no line index is built for it', () => {
    // Expected: 40 hunks, each announcing 5000 new-side lines and having none, would index ~40 * 5000
    // lines if built; the file is malformed and carries no lines at all.
    const forged = Array.from({ length: 40 }, () => '@@ -1 +1,5000 @@\n-gone\n').join('');
    const [file] = inspector.files(section('f.ts', forged));
    expect(file!.malformed).toBe(true);
    expect(file!.lines.size).toBe(0);
  });

  it('AC-19: a file without hunks is not listed', () => {
    const rename = 'diff --git a/old.ts b/new.ts\nrename from old.ts\nrename to new.ts\n';
    expect(inspector.files(rename)).toEqual([]);
  });
});

describe('Sha256Hasher', () => {
  it('AC-23: gives the hex SHA-256 of the UTF-8 text', () => {
    // Known vector for "abc".
    expect(new Sha256Hasher().sha256('abc')).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  });
});
