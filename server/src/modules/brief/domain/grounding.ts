import type {
  AnswerRisk,
  BriefAnswer,
  DroppedCounts,
  FocusItem,
  PullFile,
  RisksWrapper,
} from './brief.js';
import { MAX_REVIEW_FOCUS, MAX_RISKS } from './constants.js';
import { formatFileRef, parseFileRef } from './file-ref.js';
import { hunkNewLines } from './hunks.js';

/** The files and caller lines of the blast radius of this generation. */
export interface BlastGrounding {
  files: ReadonlySet<string>;
  callerLines: ReadonlyMap<string, ReadonlySet<number>>;
}

export interface GroundingContext {
  prFiles: readonly Pick<PullFile, 'path' | 'patch'>[];
  blast: BlastGrounding;
}

export interface GroundedAnswer {
  risks: AnswerRisk[];
  reviewFocus: FocusItem[];
  /** Removed by grounding plus removed by the caps. */
  dropped: DroppedCounts;
}

/** Blast files = changed-symbol files and caller files; caller lines per caller file. */
export function blastGroundingOf(
  changedFiles: readonly string[],
  callers: readonly { file: string; line: number }[],
): BlastGrounding {
  const files = new Set<string>(changedFiles);
  const callerLines = new Map<string, Set<number>>();
  for (const caller of callers) {
    files.add(caller.file);
    const set = callerLines.get(caller.file) ?? new Set<number>();
    set.add(caller.line);
    callerLines.set(caller.file, set);
  }
  return { files, callerLines };
}

/** The flat answer risks as the stored `Risks` wrapper. */
export function toBriefRisks(risks: readonly AnswerRisk[]): RisksWrapper {
  return { risks: [...risks] };
}

type Located =
  | { kind: 'patched'; lines: ReadonlySet<number> }
  | { kind: 'unpatched' }
  | { kind: 'blast'; callerLines: ReadonlySet<number> }
  | { kind: 'unknown' };

const NO_LINES: ReadonlySet<number> = new Set();

function anyLineInRange(lines: ReadonlySet<number>, start: number, end: number): boolean {
  if (start === end) return lines.has(start);
  for (const n of lines) if (n >= start && n <= end) return true;
  return false;
}

/**
 * AC-54 to AC-62: keeps only references to the PR files and blast files of
 * this generation, only lines that are hunk lines or caller lines, then caps
 * the lists in the model's order.
 */
export function groundAnswer(answer: BriefAnswer, ctx: GroundingContext): GroundedAnswer {
  const prFiles = new Map<string, string | null>();
  for (const file of ctx.prFiles) prFiles.set(file.path, file.patch);
  const hunkCache = new Map<string, ReadonlySet<number>>();

  const locate = (path: string): Located => {
    if (prFiles.has(path)) {
      const patch = prFiles.get(path);
      if (!patch) return { kind: 'unpatched' };
      let lines = hunkCache.get(path);
      if (!lines) {
        lines = hunkNewLines(patch);
        hunkCache.set(path, lines);
      }
      return { kind: 'patched', lines };
    }
    if (ctx.blast.files.has(path)) {
      return { kind: 'blast', callerLines: ctx.blast.callerLines.get(path) ?? NO_LINES };
    }
    return { kind: 'unknown' };
  };

  const reviewFocus: FocusItem[] = [];
  for (const item of answer.reviewFocus) {
    const where = locate(item.file);
    if (where.kind === 'unknown') continue;
    if (where.kind === 'patched') {
      if (item.line === null || !where.lines.has(item.line)) continue;
      reviewFocus.push({ ...item });
    } else if (where.kind === 'unpatched') {
      reviewFocus.push({ ...item, line: null });
    } else {
      const line = item.line !== null && where.callerLines.has(item.line) ? item.line : null;
      reviewFocus.push({ ...item, line });
    }
  }

  const risks: AnswerRisk[] = [];
  for (const risk of answer.risks) {
    const fileRefs: string[] = [];
    for (const raw of risk.fileRefs) {
      const ref = parseFileRef(raw);
      const where = locate(ref.path);
      if (where.kind === 'unknown') continue;
      if (ref.line === null || where.kind === 'unpatched') {
        fileRefs.push(formatFileRef({ path: ref.path, line: null, end: null }));
        continue;
      }
      const lines = where.kind === 'patched' ? where.lines : where.callerLines;
      const end = ref.end ?? ref.line;
      fileRefs.push(
        anyLineInRange(lines, ref.line, end)
          ? formatFileRef(ref)
          : formatFileRef({ path: ref.path, line: null, end: null }),
      );
    }
    if (fileRefs.length > 0) risks.push({ ...risk, fileRefs });
  }

  const keptRisks = risks.slice(0, MAX_RISKS);
  const keptFocus = reviewFocus.slice(0, MAX_REVIEW_FOCUS);
  return {
    risks: keptRisks,
    reviewFocus: keptFocus,
    dropped: {
      risks: answer.risks.length - keptRisks.length,
      reviewFocus: answer.reviewFocus.length - keptFocus.length,
    },
  };
}
