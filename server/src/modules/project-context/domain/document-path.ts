import { MAX_PATH_BYTES, SCANNED_FOLDERS } from './constants.js';

export type DocumentSource = 'specs' | 'docs' | 'insights';

const SAFE_PATH = /^[A-Za-z0-9._/-]+$/;

/**
 * Source label of a repository-relative path, or `null` when it is not a
 * project document. The `###` heading in the run prompt is trusted text built
 * from this path, so the rule is strict: ASCII letters, digits, `.`, `_`, `-`
 * and `/` only, at most 1024 UTF-8 bytes, relative, no empty / `.` / `..`
 * segment, no segment starting with `.`, no `node_modules`, name ends in `.md`
 * (any case). Label: nearest of `specs`/`docs`/`insights` among its folders,
 * else the basename `insights.md` → `insights`.
 */
export function classifyDocumentPath(rel: string): DocumentSource | null {
  if (!rel || new TextEncoder().encode(rel).length > MAX_PATH_BYTES) return null;
  if (!SAFE_PATH.test(rel)) return null;
  const segments = rel.split('/');
  for (const seg of segments) {
    if (seg === '' || seg === '.' || seg === '..') return null;
    if (seg.startsWith('.')) return null;
    if (seg.toLowerCase() === 'node_modules') return null;
  }
  const name = segments[segments.length - 1]!;
  if (!name.toLowerCase().endsWith('.md')) return null;

  const folders = segments.slice(0, -1);
  for (let i = folders.length - 1; i >= 0; i--) {
    const folder = folders[i]!;
    if ((SCANNED_FOLDERS as readonly string[]).includes(folder)) return folder as DocumentSource;
  }
  if (name.toLowerCase() === 'insights.md') return 'insights';
  return null;
}
