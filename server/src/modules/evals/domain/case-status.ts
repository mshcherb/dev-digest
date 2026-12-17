import type { CaseState } from './case.js';

/** Why a case result is `error`. */
export type ResultErrorReason = 'provider_error' | 'invalid_answer' | 'input_too_large' | 'timeout' | 'internal' | 'interrupted';

/** The newest result of a case from a run that is no longer `running` (AC-67). */
export interface LatestResult {
  runId: string;
  status: 'scored' | 'error';
  errorReason: ResultErrorReason | null;
  passed: boolean | null;
  expected: number | null;
  got: number | null;
  /** The content hash the case had when that run froze it. */
  contentHash: string;
  startedAt: Date;
}

export interface LatestWithEdit extends Omit<LatestResult, 'contentHash'> {
  /** The case content changed after this result (AC-68). A rename or a note does not change the hash. */
  editedSince: boolean;
}

export function editedSince(c: { contentHash: string }, latest: LatestResult): boolean {
  return c.contentHash !== latest.contentHash;
}

/** Passing = confirmed, its latest result passed, and the case has not been edited since (AC-66, AC-68). */
export function isPassing(c: { state: CaseState; contentHash: string }, latest: LatestResult | null): boolean {
  return c.state === 'confirmed' && latest !== null && latest.status === 'scored' && latest.passed === true && !editedSince(c, latest);
}

export function withEdit(c: { contentHash: string }, latest: LatestResult | null): LatestWithEdit | null {
  if (!latest) return null;
  const { contentHash: _hash, ...rest } = latest;
  return { ...rest, editedSince: editedSince(c, latest) };
}

/** X/Y of "Eval cases · X/Y passing": Y = confirmed cases, X = those passing. */
export function countCases(
  cases: readonly { state: CaseState; contentHash: string; latest: LatestResult | null }[],
): { confirmed: number; passing: number } {
  let confirmed = 0;
  let passing = 0;
  for (const c of cases) {
    if (c.state === 'confirmed') confirmed++;
    if (isPassing(c, c.latest)) passing++;
  }
  return { confirmed, passing };
}
