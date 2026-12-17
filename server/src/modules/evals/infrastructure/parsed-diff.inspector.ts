import { buildLineIndex } from '@devdigest/reviewer-core/grounding.js';
import { parseUnifiedDiff } from '../../../adapters/git/diff-parser.js';
import type { DiffInspector } from '../application/ports.js';

const FILE_HEADER = 'diff --git';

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

  files(raw: string): { path: string; lines: Set<number> }[] {
    // The parser counts the empty text after a final newline as one more context line. A frozen
    // section has no final newline, so drop it here: both ways then give the same lines.
    const text = raw.endsWith('\n') ? raw.slice(0, -1) : raw;
    const index = buildLineIndex(parseUnifiedDiff(text));
    return [...index].map(([path, lines]) => ({ path, lines }));
  }
}
