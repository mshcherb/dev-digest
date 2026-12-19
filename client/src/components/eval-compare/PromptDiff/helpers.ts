/* PromptDiff helpers — fold long runs of unchanged lines (AC-61). Pure. */
import type { AgentEvalPromptDiffLine } from "@devdigest/shared";

/** Unchanged lines kept on each side of a change. */
export const CONTEXT_LINES = 3;
/** A run is folded only when at least this many lines would hide: a button for one line saves nothing. */
export const MIN_FOLDED = 4;

export type DiffSegment =
  | { kind: "lines"; start: number; lines: AgentEvalPromptDiffLine[] }
  | { kind: "folded"; start: number; lines: AgentEvalPromptDiffLine[] };

/**
 * Split the server's lines into visible runs and folded runs of unchanged lines. `start` is the index of
 * the first line in `lines`, so it is a stable key. Changed lines are never folded; with no change at
 * all nothing is folded (the caller shows "identical").
 */
export function foldUnchanged(lines: readonly AgentEvalPromptDiffLine[]): DiffSegment[] {
  const segments: DiffSegment[] = [];
  const push = (kind: DiffSegment["kind"], start: number, end: number) => {
    if (end > start) segments.push({ kind, start, lines: lines.slice(start, end) });
  };
  if (lines.every((l) => l.kind === "same")) {
    push("lines", 0, lines.length);
    return segments;
  }
  let i = 0;
  while (i < lines.length) {
    if (lines[i]!.kind !== "same") {
      let j = i;
      while (j < lines.length && lines[j]!.kind !== "same") j += 1;
      push("lines", i, j);
      i = j;
      continue;
    }
    let j = i;
    while (j < lines.length && lines[j]!.kind === "same") j += 1;
    // [i, j) is unchanged; keep context next to a change, not at the outer edges.
    const keepHead = i === 0 ? 0 : CONTEXT_LINES;
    const keepTail = j === lines.length ? 0 : CONTEXT_LINES;
    if (j - i - keepHead - keepTail >= MIN_FOLDED) {
      push("lines", i, i + keepHead);
      push("folded", i + keepHead, j - keepTail);
      push("lines", j - keepTail, j);
    } else {
      push("lines", i, j);
    }
    i = j;
  }
  return segments;
}
