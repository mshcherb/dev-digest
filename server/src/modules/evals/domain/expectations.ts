import { ValidationError } from '../../../kernel/errors.js';
import { normalizePath, normalizeRange } from './overlap.js';
import type { Expectation } from './types.js';

export interface DiffFileLines {
  path: string;
  /** New-side line numbers covered by the hunks of this file. */
  lines: ReadonlySet<number>;
}

export type ExpectationReason =
  | 'unknown_file'
  | 'one_null_line'
  | 'line_not_integer'
  | 'line_below_1'
  | 'start_after_end'
  | 'no_hunk_line'
  | 'duplicate';

function reject(index: number, reason: ExpectationReason): never {
  throw new ValidationError(`Eval expectation ${index + 1} is invalid.`, { expectation: index, reason });
}

/** True when some hunk line lies in [start, end]. Scans the hunk lines: the end is user input. */
function touchesHunk(lines: ReadonlySet<number>, start: number, end: number): boolean {
  for (const n of lines) if (n >= start && n <= end) return true;
  return false;
}

/**
 * Checks the expectations of a case against the files of its frozen diff (AC-19). Throws a
 * `ValidationError` whose details name the first bad expectation by its 0-based index. The details
 * never hold a file name or any diff text.
 */
export function validateExpectations(
  expectations: readonly Expectation[],
  files: readonly DiffFileLines[],
): void {
  const byPath = new Map<string, ReadonlySet<number>>();
  for (const f of files) byPath.set(normalizePath(f.path), f.lines);
  const seen = new Set<string>();

  expectations.forEach((e, index) => {
    const lines = byPath.get(normalizePath(e.file));
    if (lines === undefined) return reject(index, 'unknown_file');

    const { startLine, endLine } = e;
    if ((startLine === null) !== (endLine === null)) return reject(index, 'one_null_line');
    if (startLine !== null && endLine !== null) {
      if (!Number.isInteger(startLine) || !Number.isInteger(endLine)) return reject(index, 'line_not_integer');
      if (startLine < 1 || endLine < 1) return reject(index, 'line_below_1');
      if (startLine > endLine) return reject(index, 'start_after_end');
      if (!touchesHunk(lines, startLine, endLine)) return reject(index, 'no_hunk_line');
    }

    const range = normalizeRange(startLine, endLine);
    // An array in JSON text cannot be confused with another one, whatever the file name holds.
    const key = JSON.stringify([normalizePath(e.file), range?.start ?? null, range?.end ?? null]);
    if (seen.has(key)) return reject(index, 'duplicate');
    seen.add(key);
  });
}
