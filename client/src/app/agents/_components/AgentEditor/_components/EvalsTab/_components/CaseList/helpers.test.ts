import { describe, it, expect } from "vitest";
import type { AgentEvalLatestResult } from "@devdigest/shared";
import { caseStatus, expectationTag } from "./helpers";

const latest = (over: Partial<AgentEvalLatestResult>): AgentEvalLatestResult => ({
  run_id: "r",
  status: "scored",
  error_reason: null,
  passed: true,
  expected: 1,
  got: 1,
  edited_since: false,
  started_at: "2026-12-17T12:00:00.000Z",
  ...over,
});
const exp = (severity: string | null, category: string | null) => ({
  file: "a.ts",
  start_line: null,
  end_line: null,
  severity,
  category,
  title: null,
});

describe("caseStatus", () => {
  it("AC-67: passed, not passed, error and never run are four different statuses", () => {
    // A scored result reads its flag; an error has no flag; no result is never run.
    expect(caseStatus(latest({}))).toBe("passed");
    expect(caseStatus(latest({ passed: false }))).toBe("failed");
    expect(caseStatus(latest({ status: "error", passed: null, expected: null, got: null }))).toBe("error");
    expect(caseStatus(null)).toBe("never");
    expect(caseStatus(latest({ status: "pending", passed: null }))).toBe("never");
  });
});

describe("expectationTag", () => {
  it("AC-67: severity is upper case, category as written, joined with a dot", () => {
    expect(expectationTag({ kind: "must_find", expectations: [exp("high", "security")] })).toBe("HIGH · security");
  });
  it("AC-67: a missing part is left out; neither part means no tag; only the first expectation counts", () => {
    expect(expectationTag({ kind: "must_find", expectations: [exp(null, "bug")] })).toBe("bug");
    expect(expectationTag({ kind: "must_find", expectations: [exp("low", null)] })).toBe("LOW");
    expect(expectationTag({ kind: "must_find", expectations: [exp(null, null), exp("high", "x")] })).toBeNull();
    expect(expectationTag({ kind: "must_find", expectations: [] })).toBeNull();
  });
  it("AC-67: a must_not_flag case has no tag", () => {
    expect(expectationTag({ kind: "must_not_flag", expectations: [exp("high", "security")] })).toBeNull();
  });
});
