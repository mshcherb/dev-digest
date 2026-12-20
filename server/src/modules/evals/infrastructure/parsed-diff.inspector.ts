import { buildLineIndex } from '@devdigest/reviewer-core';
import { parseUnifiedDiff } from '../../../adapters/git/diff-parser.js';
import type { DiffInspector } from '../application/ports.js';

const FILE_HEADER = 'diff --git';
const HUNK_HEADER = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/;
/** Lines git prints between `diff --git` and `---`. They belong to the file that follows them. */
const EXTENDED_HEADERS = [
  'index ',
  'new file mode',
  'deleted file mode',
  'old mode',
  'new mode',
  'similarity index',
  'dissimilarity index',
  'rename from',
  'rename to',
  'copy from',
  'copy to',
];

/** Highest new-side line a hunk header may start at; a real file has far fewer lines, and beyond 2^53 `n++` stops. */
const MAX_HUNK_START = 1_000_000_000;

/**
 * A hunk whose header does not fit its body: it starts where no file has lines, or it announces more than
 * one new-side line and has none (a pure deletion announces 0 or 1).
 */
function forgedHunk(h: { newStart: number; newLines: number; newLineNumbers?: number[] }): boolean {
  if (!(h.newStart <= MAX_HUNK_START)) return true;
  return (h.newLineNumbers?.length ?? 0) === 0 && h.newLines > 1;
}

/** Path of a `---` / `+++` line: the text after the marker, cut at a tab (timestamp), without `a/` or `b/`. */
function headerPath(line: string, prefix: 'a/' | 'b/'): string {
  const tab = line.indexOf('\t', 4);
  const text = (tab === -1 ? line.slice(4) : line.slice(4, tab)).trim();
  return text.startsWith(prefix) ? text.slice(2) : text;
}

/**
 * A pasted diff in the form the parser reads: LF line ends, no trailing newline, and, when the paste
 * has no `diff --git` line at all, one such line before each `---` / `+++` pair that stands outside a
 * hunk (the parser starts a file only at `diff --git`, so it would merge the files). Whether a line is
 * inside a hunk comes from the counts of its `@@` line, so a removed line `-- x` (printed `--- x`) is
 * content. One pass over the lines; the only pattern is anchored and runs on one line.
 */
export function normalizePastedDiff(raw: string): string {
  let text = raw.includes('\r') ? raw.split('\r\n').join('\n') : raw;
  let end = text.length;
  while (end > 0 && text.charCodeAt(end - 1) === 10) end--;
  text = text.slice(0, end);
  if (text.startsWith(FILE_HEADER) || text.includes(`\n${FILE_HEADER}`)) return text;

  const lines = text.split('\n');
  const out: string[] = [];
  let oldLeft = 0;
  let newLeft = 0;
  /** Where the extended header lines directly before the current line start in `out`, or -1. */
  let pending = -1;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!;
    const hunk = HUNK_HEADER.exec(line);
    if (hunk) {
      oldLeft = hunk[2] === undefined ? 1 : Number(hunk[2]);
      newLeft = hunk[4] === undefined ? 1 : Number(hunk[4]);
      pending = -1;
      out.push(line);
      continue;
    }
    if (oldLeft > 0 || newLeft > 0) {
      const c = line.charAt(0);
      if (c === '+') newLeft--;
      else if (c === '-') oldLeft--;
      else if (c !== '\\') {
        // Context line, also an empty one (an editor may have stripped the space).
        oldLeft--;
        newLeft--;
      }
      out.push(line);
      continue;
    }
    if (line.startsWith('--- ') && lines[i + 1]?.startsWith('+++ ')) {
      const newPath = headerPath(lines[i + 1]!, 'b/');
      const path = newPath === '/dev/null' ? headerPath(line, 'a/') : newPath;
      out.splice(pending === -1 ? out.length : pending, 0, `${FILE_HEADER} a/${path} b/${path}`);
      pending = -1;
    } else if (EXTENDED_HEADERS.some((h) => line.startsWith(h))) {
      if (pending === -1) pending = out.length;
    } else {
      pending = -1;
    }
    out.push(line);
  }
  return out.join('\n');
}

/** Path of a section: its first `+++` line before the first hunk, read as `parseUnifiedDiff` reads it. */
function sectionPath(lines: readonly string[]): string | null {
  for (const line of lines) {
    if (line.startsWith('@@')) return null;
    if (line.startsWith('+++ ')) {
      const p = line.slice(4).replace(/^b\//, '').trim();
      return p === '/dev/null' || p === '' ? null : p;
    }
  }
  return null;
}

/**
 * Exact-path section of a unified diff. Not `sliceDiff`: that matches the path as a substring and
 * falls back to the whole diff, which would freeze `a.tsx` into a case for `a.ts`.
 */
export class ParsedDiffInspector implements DiffInspector {
  sectionFor(raw: string, path: string): string | null {
    const lines = raw.split('\n');
    const starts: number[] = [];
    lines.forEach((line, i) => {
      if (line.startsWith(FILE_HEADER)) starts.push(i);
    });
    // Text before the first `diff --git` line is a section of its own, as the parser reads it.
    const bounds = starts[0] === 0 ? starts : [0, ...starts];
    for (let s = 0; s < bounds.length; s++) {
      const part = lines.slice(bounds[s], bounds[s + 1] ?? lines.length);
      if (sectionPath(part) !== path) continue;
      const text = part.join('\n');
      return text.endsWith('\n') ? text.slice(0, -1) : text;
    }
    return null;
  }

  normalize(raw: string): string {
    return normalizePastedDiff(raw);
  }

  files(raw: string): { path: string; lines: Set<number>; malformed?: boolean }[] {
    // The parser counts the empty text after a final newline as one more context line. A frozen
    // section has no final newline, so drop it here: both ways then give the same lines.
    const text = raw.endsWith('\n') ? raw.slice(0, -1) : raw;
    const parsed = parseUnifiedDiff(text);
    const bad = new Set(parsed.files.filter((f) => f.hunks.some(forgedHunk)).map((f) => f.path));
    // A forged file is refused as a whole by the caller: do not build its (bounded but large) index.
    const index = buildLineIndex({
      ...parsed,
      files: parsed.files.map((f) => (bad.has(f.path) ? { ...f, hunks: [] } : f)),
    });
    return [...index].map(([path, lines]) => (bad.has(path) ? { path, lines, malformed: true } : { path, lines }));
  }
}
