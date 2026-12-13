export interface FileRef {
  path: string;
  /** Start line, or null when the reference has no line part. */
  line: number | null;
  /** End of a `start-end` range, null for a single line or no line part. */
  end: number | null;
}

const LINE_PART = /^(\d{1,9})(?:-(\d{1,9}))?$/;

/**
 * Reads `path`, `path:line` or `path:start-end` (a range navigates to its
 * start). A suffix that is not a line part stays in the path, so the path
 * check rejects it. Splits at the last colon: no backtracking.
 */
export function parseFileRef(ref: string): FileRef {
  const text = ref.trim();
  const colon = text.lastIndexOf(':');
  if (colon > 0) {
    const part = LINE_PART.exec(text.slice(colon + 1));
    if (part) {
      const start = Number(part[1]);
      const end = part[2] === undefined ? null : Number(part[2]);
      return {
        path: text.slice(0, colon),
        line: start,
        end: end !== null && end > start ? end : null,
      };
    }
  }
  return { path: text, line: null, end: null };
}

export function formatFileRef(ref: FileRef): string {
  if (ref.line === null) return ref.path;
  return ref.end === null ? `${ref.path}:${ref.line}` : `${ref.path}:${ref.line}-${ref.end}`;
}
