export interface Range {
  start: number;
  end: number;
}

export interface Located {
  file: string;
  startLine: number | null;
  endLine: number | null;
}

/** Trim, `\` to `/`, strip leading `./` and `/`. Case-sensitive; `a/` and `b/` stay (can be real folders). */
export function normalizePath(path: string): string {
  let p = path.trim().replace(/\\/g, '/');
  for (;;) {
    if (p.startsWith('./')) p = p.slice(2);
    else if (p.startsWith('/')) p = p.slice(1);
    else break;
  }
  return p;
}

/** Inclusive range with min/max swapped; `null` means the whole file (both lines null, or any one missing). */
export function normalizeRange(start: number | null, end: number | null): Range | null {
  if (start === null || end === null) return null;
  return { start: Math.min(start, end), end: Math.max(start, end) };
}

/** Same normalised file and `max(starts) <= min(ends)`; a whole-file side overlaps every line of that file. */
export function overlaps(a: Located, b: Located): boolean {
  if (normalizePath(a.file) !== normalizePath(b.file)) return false;
  const ra = normalizeRange(a.startLine, a.endLine);
  const rb = normalizeRange(b.startLine, b.endLine);
  if (ra === null || rb === null) return true;
  return Math.max(ra.start, rb.start) <= Math.min(ra.end, rb.end);
}
