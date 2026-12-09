import type { ReviewRecord, RunSummary, Severity, Verdict } from "@devdigest/shared";

/** Open CRITICAL findings. Fallback when the run row (with its server-side `blockers`) is unknown. */
export function countBlockers(
  findings: { severity: Severity; dismissed_at: string | null }[],
): number {
  return findings.filter((f) => f.severity === "CRITICAL" && !f.dismissed_at).length;
}

/** The newest review row of kind `review` (summary rows are not reviews); null when there is none. */
export function newestReview(reviews: readonly ReviewRecord[] | null | undefined): ReviewRecord | null {
  let newest: ReviewRecord | null = null;
  for (const review of reviews ?? []) {
    if (review.kind !== "review") continue;
    if (!newest || Date.parse(review.created_at) > Date.parse(newest.created_at)) newest = review;
  }
  return newest;
}

export interface ReviewBannerFacts {
  verdict: Verdict | null;
  score: number | null;
  findingsCount: number;
  blockers: number;
}

/**
 * What the brief banner shows of a review: its verdict, score, findings and blockers.
 * `runSummary` is the run entry whose `run_id` matches the review (the same rule as
 * `ReviewRunAccordion`); null when the PR has no review.
 */
export function reviewBannerFacts(
  review: ReviewRecord | null,
  runSummary: Pick<RunSummary, "blockers"> | null | undefined,
): ReviewBannerFacts | null {
  if (!review) return null;
  return {
    verdict: review.verdict,
    score: review.score,
    findingsCount: review.findings.length,
    blockers: runSummary?.blockers ?? countBlockers(review.findings),
  };
}
