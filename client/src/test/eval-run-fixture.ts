/* Builders of eval run answers for component tests: the shapes of `GET /eval-runs/:id` and the run lists. */
import type { AgentEvalCaseResult, AgentEvalMetrics, AgentEvalRunDetail, AgentEvalRunSummary } from "@devdigest/shared";

export const METRICS: AgentEvalMetrics = {
  recall: 1,
  precision: 0.5,
  grounding: 0.75,
  tp: 1,
  must_find_total: 1,
  fp: 1,
  kept: 3,
  dropped: 1,
  duplicates: 1,
  unlabelled: 2,
  passed: 1,
  scored: 2,
  errors: 0,
  total: 2,
};

export function runSummary(over: Partial<AgentEvalRunSummary> = {}): AgentEvalRunSummary {
  return {
    id: "run1",
    agent_id: "ag1",
    agent_name: "General Reviewer",
    agent_deleted: false,
    agent_version: 7,
    fingerprint: "a1b2c3d4e5f6a7b8",
    scope: "full",
    status: "completed",
    fail_reason: null,
    provider: "openai",
    model: "model-x",
    strategy: "single-pass",
    dataset_version: "3fa9c1d2aabbccdd",
    case_count: 2,
    metrics: METRICS,
    done: 2,
    tokens_in: 2000,
    tokens_out: 400,
    cost_usd: 0.0123,
    cost_complete: true,
    duration_ms: 1500,
    started_at: "2026-12-17T14:27:48.470Z",
    finished_at: "2026-12-17T14:27:50.000Z",
    ...over,
  };
}

export function caseResult(over: Partial<AgentEvalCaseResult> = {}): AgentEvalCaseResult {
  return {
    case_id: "c1",
    name: "Null check",
    kind: "must_find",
    position: 0,
    content_hash: "h1",
    pr: { number: 7, title: "PR title", author: "ann", body: "PR body" },
    diff: "diff --git a/src/a.ts b/src/a.ts\n--- a/src/a.ts\n+++ b/src/a.ts\n@@ -1,2 +1,3 @@\n a\n+b\n c",
    expectations: [
      { file: "src/a.ts", start_line: 2, end_line: 2, severity: null, category: null, title: "Null deref", outcome: "matched" },
    ],
    status: "scored",
    error_reason: null,
    passed: true,
    expected: 1,
    got: 1,
    kept: [
      {
        file: "src/a.ts",
        start_line: 2,
        end_line: 2,
        severity: "WARNING",
        category: "bug",
        title: "Possible null",
        rationale: "b can be undefined",
        suggestion: null,
        confidence: 0.8,
        label: "matched",
        expectation_index: 0,
      },
    ],
    dropped: [],
    duration_ms: 7,
    tokens_in: 1000,
    tokens_out: 200,
    cost_usd: 0.005,
    ...over,
  };
}

export function runDetail(over: Partial<AgentEvalRunDetail> = {}): AgentEvalRunDetail {
  return {
    ...runSummary(),
    snapshot: { system_prompt: "sys", skills: [] },
    cases: [caseResult()],
    ...over,
  };
}
