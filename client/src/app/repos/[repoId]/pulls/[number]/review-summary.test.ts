import { describe, it, expect } from "vitest";
import type { ReviewRecord } from "@devdigest/shared";
import { countBlockers, newestReview, reviewBannerFacts } from "./review-summary";

const finding = (severity: "CRITICAL" | "WARNING", dismissed_at: string | null = null) =>
  ({ severity, dismissed_at }) as ReviewRecord["findings"][number];

const review = (over: Partial<ReviewRecord>): ReviewRecord => ({
  id: "r",
  pr_id: "p1",
  agent_id: null,
  run_id: "run1",
  kind: "review",
  verdict: "request_changes",
  summary: null,
  score: 61,
  model: null,
  created_at: "2026-12-01T10:00:00Z",
  findings: [],
  ...over,
});

describe("countBlockers", () => {
  it("counts only CRITICAL findings that are not dismissed", () => {
    expect(
      countBlockers([
        { severity: "CRITICAL", dismissed_at: null },
        { severity: "CRITICAL", dismissed_at: "2026-01-01T00:00:00Z" },
        { severity: "WARNING", dismissed_at: null },
        { severity: "CRITICAL", dismissed_at: null },
      ]),
    ).toBe(2);
  });
  it("is 0 for an empty list", () => {
    expect(countBlockers([])).toBe(0);
  });
});

describe("review summary", () => {
  it("AC-14: newestReview picks the newest review row and ignores summaries", () => {
    const older = review({ id: "old", created_at: "2026-12-01T10:00:00Z" });
    const newer = review({ id: "new", created_at: "2026-12-02T10:00:00Z" });
    const summary = review({ id: "sum", kind: "summary", created_at: "2026-12-03T10:00:00Z" });
    expect(newestReview([older, summary, newer])?.id).toBe("new");
    expect(newestReview([summary])).toBeNull();
  });

  it("AC-14: blockers come from the run summary when present, else from open CRITICAL findings", () => {
    const r = review({
      findings: [finding("CRITICAL"), finding("CRITICAL", "2026-12-01T00:00:00Z"), finding("WARNING")],
    });
    expect(reviewBannerFacts(r, { blockers: 5 })).toEqual({
      verdict: "request_changes",
      score: 61,
      findingsCount: 3,
      blockers: 5,
    });
    expect(reviewBannerFacts(r, { blockers: null })?.blockers).toBe(1);
    expect(reviewBannerFacts(r, undefined)?.blockers).toBe(1);
  });

  it("AC-17: no review → null", () => {
    expect(newestReview([])).toBeNull();
    expect(newestReview(undefined)).toBeNull();
    expect(reviewBannerFacts(null, null)).toBeNull();
  });
});
