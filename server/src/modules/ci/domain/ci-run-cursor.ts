// Keyset cursor of `GET /ci/runs`: the `(ran_at, id)` of the last row of a page, as an opaque URL-safe string.
// `ranAt` is kept as the database's own text (microseconds) so the next page starts exactly after that row.
export interface CiRunCursor {
  ranAt: string;
  id: string;
}

const RAN_AT_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}Z$/;
const ID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function encodeCiRunCursor(c: CiRunCursor): string {
  return btoa(`${c.ranAt}|${c.id}`).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** Null when the text is not a cursor this module produced. */
export function decodeCiRunCursor(text: string): CiRunCursor | null {
  try {
    const padded = text.replace(/-/g, '+').replace(/_/g, '/');
    const [ranAt, id, extra] = atob(padded).split('|');
    if (extra !== undefined || !ranAt || !id) return null;
    return RAN_AT_RE.test(ranAt) && ID_RE.test(id) ? { ranAt, id } : null;
  } catch {
    return null;
  }
}
