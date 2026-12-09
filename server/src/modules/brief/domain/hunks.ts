const HUNK_HEADER = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/;

/**
 * New-side line numbers of the added and context lines inside every hunk of a
 * unified patch. Hunk bodies are bounded by the counts of their header, so a
 * removed line that starts with `--` is not mistaken for a file header.
 * Linear in the patch length.
 */
export function hunkNewLines(patch: string | null | undefined): Set<number> {
  const lines = new Set<number>();
  if (!patch) return lines;
  let oldLeft = 0;
  let newLeft = 0;
  let newNo = 0;
  for (const line of patch.split('\n')) {
    const header = HUNK_HEADER.exec(line);
    if (header) {
      oldLeft = header[2] === undefined ? 1 : Number(header[2]);
      newLeft = header[4] === undefined ? 1 : Number(header[4]);
      newNo = Number(header[3]);
      continue;
    }
    if (oldLeft <= 0 && newLeft <= 0) continue;
    const mark = line.charAt(0);
    if (mark === '\\') continue; // "\ No newline at end of file"
    if (mark === '-') {
      oldLeft -= 1;
    } else if (mark === '+') {
      newLeft -= 1;
      lines.add(newNo);
      newNo += 1;
    } else {
      // Context line (an empty line is a context line whose space was stripped).
      oldLeft -= 1;
      newLeft -= 1;
      lines.add(newNo);
      newNo += 1;
    }
  }
  return lines;
}

/** New-side line range of one hunk, both ends inclusive. */
export type HunkRange = readonly [start: number, end: number];

/**
 * New-side ranges of the hunks of a unified patch, read from the `@@` headers
 * only (`c` to `c + d - 1`; `d` defaults to 1). Hunks without new-side lines
 * (`d` = 0) are skipped. No hunk body line is read.
 */
export function hunkNewRanges(patch: string | null | undefined): HunkRange[] {
  const ranges: HunkRange[] = [];
  if (!patch) return ranges;
  for (const line of patch.split('\n')) {
    const header = HUNK_HEADER.exec(line);
    if (!header) continue;
    const start = Number(header[3]);
    const count = header[4] === undefined ? 1 : Number(header[4]);
    if (count > 0) ranges.push([start, start + count - 1]);
  }
  return ranges;
}
