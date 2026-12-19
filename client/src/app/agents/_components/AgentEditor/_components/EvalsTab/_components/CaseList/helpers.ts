/* CaseList helpers — the two pure rules of a row: which status its icon shows, and the tag of the first
   expectation. Both read only the case row the list already carries. */
import type { AgentEvalCaseRow, AgentEvalLatestResult } from "@devdigest/shared";

export type CaseStatus = "passed" | "failed" | "error" | "never";

/** Status of the latest result; no result, or one that is neither scored nor an error, is "never". */
export function caseStatus(latest: AgentEvalLatestResult | null): CaseStatus {
  if (latest?.status === "error") return "error";
  if (latest?.passed == null) return "never";
  return latest.passed ? "passed" : "failed";
}

/**
 * "SEVERITY · category" of the first expectation; a part that is not set is left out, and a case
 * that sets neither has no tag (null). A must_not_flag case has no tag here: the row names its kind.
 */
export function expectationTag(c: Pick<AgentEvalCaseRow, "kind" | "expectations">): string | null {
  if (c.kind === "must_not_flag") return null;
  const first = c.expectations[0];
  if (!first) return null;
  const parts = [first.severity?.trim().toUpperCase(), first.category?.trim()].filter((p): p is string => !!p);
  return parts.length > 0 ? parts.join(" · ") : null;
}
