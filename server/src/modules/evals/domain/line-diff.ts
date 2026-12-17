export type LineDiffKind = 'same' | 'added' | 'removed';

export interface LineDiffEntry {
  kind: LineDiffKind;
  text: string;
}

/** Above this many cells (old lines × new lines, after the common head and tail are cut) the exact diff is not computed. */
export const LINE_DIFF_MAX_CELLS = 4_000_000;

const linesOf = (text: string): string[] => (text === '' ? [] : text.split('\n'));

/**
 * Line diff of two texts (the system prompts of two runs). The common head and tail are cut first,
 * the middle goes through a longest-common-subsequence table. A middle above `LINE_DIFF_MAX_CELLS`
 * cells is not compared: every old line is `removed` and every new line `added`, so two huge prompts
 * cannot block the event loop. The table holds numbers up to the shorter side, which is at most 2 000 there.
 */
export function diffLines(oldText: string, newText: string): LineDiffEntry[] {
  const a = linesOf(oldText);
  const b = linesOf(newText);

  let head = 0;
  while (head < a.length && head < b.length && a[head] === b[head]) head++;
  let tail = 0;
  while (tail < a.length - head && tail < b.length - head && a[a.length - 1 - tail] === b[b.length - 1 - tail]) tail++;

  const out: LineDiffEntry[] = [];
  for (let i = 0; i < head; i++) out.push({ kind: 'same', text: a[i]! });
  out.push(...diffMiddle(a.slice(head, a.length - tail), b.slice(head, b.length - tail)));
  for (let i = a.length - tail; i < a.length; i++) out.push({ kind: 'same', text: a[i]! });
  return out;
}

function diffMiddle(a: string[], b: string[]): LineDiffEntry[] {
  if (a.length === 0 || b.length === 0 || a.length * b.length > LINE_DIFF_MAX_CELLS) {
    return [
      ...a.map((text): LineDiffEntry => ({ kind: 'removed', text })),
      ...b.map((text): LineDiffEntry => ({ kind: 'added', text })),
    ];
  }
  const width = b.length + 1;
  // lcs[i * width + j] = length of the common subsequence of a[i..] and b[j..].
  const lcs = new Uint16Array((a.length + 1) * width);
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) {
      lcs[i * width + j] =
        a[i] === b[j] ? lcs[(i + 1) * width + j + 1]! + 1 : Math.max(lcs[(i + 1) * width + j]!, lcs[i * width + j + 1]!);
    }
  }
  const out: LineDiffEntry[] = [];
  let i = 0;
  let j = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      out.push({ kind: 'same', text: a[i]! });
      i++;
      j++;
    } else if (lcs[(i + 1) * width + j]! >= lcs[i * width + j + 1]!) {
      out.push({ kind: 'removed', text: a[i++]! });
    } else {
      out.push({ kind: 'added', text: b[j++]! });
    }
  }
  while (i < a.length) out.push({ kind: 'removed', text: a[i++]! });
  while (j < b.length) out.push({ kind: 'added', text: b[j++]! });
  return out;
}
