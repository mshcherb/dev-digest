import { findingNotInDiff } from './errors.js';
import type { Expectation } from './types.js';

/**
 * Finding kinds the citation-grounding gate keeps without a hunk (AC-91). Mirrors
 * `FULL_FILE_KINDS` in `reviewer-core/src/grounding.ts`; a test compares both for every `FindingKind`.
 */
export const FULL_FILE_KINDS = ['secret_leak', 'lethal_trifecta', 'phantom', 'hook'] as const;

export function isFullFileKind(kind: string | null | undefined): boolean {
  return kind !== null && kind !== undefined && (FULL_FILE_KINDS as readonly string[]).includes(kind);
}

export const EVAL_CASE_NAME_MAX = 200;

export interface ProposedFinding {
  title: string;
  file: string;
  startLine: number;
  endLine: number;
  kind?: string | null;
  severity?: string | null;
  category?: string | null;
}

/** The finding's title (trimmed, at most 200 characters), else its file. */
export function proposeName(finding: Pick<ProposedFinding, 'title' | 'file'>): string {
  let name = (finding.title.trim() || finding.file).slice(0, EVAL_CASE_NAME_MAX);
  // Do not end on half of a surrogate pair.
  const last = name.charCodeAt(name.length - 1);
  if (last >= 0xd800 && last <= 0xdbff) name = name.slice(0, -1);
  return name.trim();
}

/**
 * The expectation a finding proposes. A finding whose lines meet a hunk keeps its range. One that
 * does not is refused (AC-10), except the full-file kinds, which become a whole-file expectation (AC-91).
 */
export function proposeExpectation(finding: ProposedFinding, fileLines: ReadonlySet<number>): Expectation {
  const lo = Math.min(finding.startLine, finding.endLine);
  const hi = Math.max(finding.startLine, finding.endLine);
  let inHunk = false;
  for (const n of fileLines) {
    if (n >= lo && n <= hi) {
      inHunk = true;
      break;
    }
  }
  const described = { severity: finding.severity ?? null, category: finding.category ?? null, title: finding.title };
  if (inHunk) return { file: finding.file, startLine: finding.startLine, endLine: finding.endLine, ...described };
  if (isFullFileKind(finding.kind)) return { file: finding.file, startLine: null, endLine: null, ...described };
  throw findingNotInDiff();
}
