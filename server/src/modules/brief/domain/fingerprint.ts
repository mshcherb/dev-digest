import type { PullFile } from './brief.js';

const byCodePoint = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

/**
 * SHA-256 of the canonical list of the files a brief is built from: sorted by
 * path, one JSON line per file (`path`, additions, deletions, patch or empty).
 * Computed the same way for the stored brief and for the PR's current files, so
 * a changed file list is detected even when the head SHA did not move.
 */
export function filesFingerprint(
  files: readonly PullFile[],
  sha256: (text: string) => string,
): string {
  const lines = [...files]
    .sort((a, b) => byCodePoint(a.path, b.path))
    .map((f) => JSON.stringify([f.path, f.additions, f.deletions, f.patch ?? '']));
  return sha256(lines.join('\n'));
}
