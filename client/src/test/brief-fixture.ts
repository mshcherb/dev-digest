/* A complete stored brief for component and hook tests (same shape as server/test/fixtures/pr-brief.json). */
import type { PrBrief, PrBriefResponse } from "@devdigest/shared";

export const BRIEF: PrBrief = {
  summary: "Adds idempotency keys to the payments retry path.",
  risks: {
    risks: [
      {
        kind: "behavior",
        title: "Retry may double-charge",
        explanation: "The retry wrapper no longer checks the stored key before charging.",
        severity: "high",
        file_refs: ["src/payments/retry.ts:42", "src/payments/charge.ts"],
      },
      {
        kind: "perf",
        title: "Extra lookup per call",
        explanation: "Each charge reads the key table once.",
        severity: "medium",
        file_refs: ["src/payments/charge.ts:10-20"],
      },
      {
        kind: "style",
        title: "Naming drift",
        explanation: "Helper names differ from the rest of the module.",
        severity: "low",
        file_refs: ["src/payments/names.ts"],
      },
    ],
  },
  review_focus: [
    { file: "src/payments/retry.ts", line: 42, reason: "key check removed" },
    { file: "README.md", line: null, reason: "no patch available" },
  ],
  meta: {
    head_sha: "a1b2c3d4",
    files_fingerprint: "0".repeat(64),
    generated_at: "2026-12-08T10:00:00.000Z",
    provider: "openrouter",
    model: "deepseek/deepseek-v4-flash",
    tokens_in: 6100,
    tokens_out: 900,
    cost_usd: 0.0042,
    attempts: 1,
    missing_inputs: [],
    dropped: { risks: 0, review_focus: 0 },
  },
};

export const briefResponse = (brief: PrBrief | null, stale = false): PrBriefResponse => ({
  brief,
  stale,
});
