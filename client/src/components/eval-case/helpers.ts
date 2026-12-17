/* Pure helpers of the shared eval-case components (frozen diff, expectations). */
import type { AgentEvalExpectation } from "@devdigest/shared";
import type { Line } from "@/components/diff-viewer";

/** Limits of the contract (`AgentEvalCaseFromFinding`, `AgentEvalCaseUpdate`). */
export const EVAL_MIN_EXPECTATIONS = 1;
export const EVAL_MAX_EXPECTATIONS = 10;
export const EVAL_NAME_MAX = 200;
export const EVAL_NOTE_MAX = 4000;

export interface FrozenFile {
  /** Path of the file in the new tree (the old one for a deleted file). */
  path: string;
  /** Unified-diff text from the first `@@` on, ready for `parsePatch`. Empty when the file has no hunk. */
  patch: string;
}

const DIFF_HEADER = "diff --git ";

function stripPrefix(raw: string, prefix: "a/" | "b/"): string {
  const withoutTab = raw.split("\t")[0]!.trim();
  return withoutTab.startsWith(prefix) ? withoutTab.slice(2) : withoutTab;
}

function pathOfHeader(header: string[]): string {
  const plus = header.find((l) => l.startsWith("+++ "));
  const minus = header.find((l) => l.startsWith("--- "));
  if (plus && !plus.startsWith("+++ /dev/null")) return stripPrefix(plus.slice(4), "b/");
  if (minus && !minus.startsWith("--- /dev/null")) return stripPrefix(minus.slice(4), "a/");
  const git = header.find((l) => l.startsWith(DIFF_HEADER));
  if (git) {
    const m = /^diff --git a\/(.+) b\/(.+)$/.exec(git);
    if (m) return m[2]!;
  }
  return "";
}

/**
 * Split the frozen diff of a case into files. A file starts at a `diff --git` line; its path comes
 * from the first `+++` line before the first `@@` and its patch starts at that `@@`, so the header
 * lines never reach `parsePatch` (they would show as changed rows). Only the lines before the first
 * `@@` are read as header: a removed line `--- x` inside a hunk stays a removed row.
 */
export function splitFrozenDiff(text: string | null | undefined): FrozenFile[] {
  if (!text) return [];
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  const chunks: string[][] = [];
  for (const line of lines) {
    if (line.startsWith(DIFF_HEADER) || chunks.length === 0) chunks.push([line]);
    else chunks[chunks.length - 1]!.push(line);
  }
  const files: FrozenFile[] = [];
  for (const chunk of chunks) {
    while (chunk.length > 0 && chunk[chunk.length - 1] === "") chunk.pop();
    if (chunk.length === 0) continue;
    const firstHunk = chunk.findIndex((l) => l.startsWith("@@"));
    const header = firstHunk === -1 ? chunk : chunk.slice(0, firstHunk);
    const patch = firstHunk === -1 ? "" : chunk.slice(firstHunk).join("\n");
    files.push({ path: pathOfHeader(header), patch });
  }
  return files;
}

/** `./src/a.ts` and `src\a.ts` name `src/a.ts`; `a/x.ts` stays different from `x.ts`. */
export function normalizeDiffPath(path: string): string {
  let p = path.trim().replace(/\\/g, "/");
  while (p.startsWith("./")) p = p.slice(2);
  return p;
}

export interface ExpectedMarks {
  /** The file is expected as a whole (both lines null): no row is marked, the heading is. */
  wholeFile: boolean;
  ranges: { start: number; end: number }[];
}

/** The expectations that name `path`, as ranges of new-side lines (a reversed range is read as ordered). */
export function expectedMarks(path: string, expectations: readonly AgentEvalExpectation[]): ExpectedMarks {
  const target = normalizeDiffPath(path);
  const marks: ExpectedMarks = { wholeFile: false, ranges: [] };
  for (const e of expectations) {
    if (normalizeDiffPath(e.file) !== target) continue;
    if (e.start_line == null && e.end_line == null) marks.wholeFile = true;
    else if (e.start_line != null && e.end_line != null) {
      marks.ranges.push({ start: Math.min(e.start_line, e.end_line), end: Math.max(e.start_line, e.end_line) });
    }
  }
  return marks;
}

/** An added or context row whose new-side number lies in an expected range. */
export function isExpectedLine(ln: Line, marks: ExpectedMarks): boolean {
  if (ln.kind === "del" || ln.kind === "hunk" || ln.newNo == null) return false;
  const n = ln.newNo;
  return marks.ranges.some((r) => n >= r.start && n <= r.end);
}

export function emptyExpectation(file = ""): AgentEvalExpectation {
  return { file, start_line: 1, end_line: 1, severity: null, category: null, title: null };
}

/** Value of a line input: empty → null; anything else as typed number (the server names a bad one). */
export function parseLineInput(raw: string): number | null {
  if (raw.trim() === "") return null;
  const n = Number(raw);
  return Number.isFinite(n) ? n : null;
}
