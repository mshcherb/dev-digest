import { describe, it, expect } from "vitest";
import type { AgentEvalCase } from "@devdigest/shared";
import { ApiError } from "@/lib/api";
import { createBody, diffErrorKey, diffPreviewState, emptyCaseForm, formValueOf, hasUnsavedEdits, updateBody } from "./helpers";

const CASE: AgentEvalCase = {
  id: "c1",
  agent_id: "ag1",
  name: "My case",
  kind: "must_find",
  state: "confirmed",
  note: null,
  pr: { number: null, title: "", author: null, body: null },
  diff: "diff --git a/a.ts b/a.ts\n--- a/a.ts\n+++ b/a.ts\n@@ -1 +1,2 @@\n a\n+b",
  expectations: [{ file: "a.ts", start_line: 2, end_line: 2, severity: null, category: null, title: null }],
  provenance: null,
  content_hash: "h",
  created_at: "2026-12-17T10:00:00Z",
  updated_at: "2026-12-17T10:00:00Z",
};

const rejection = (code: string, details?: unknown) => new ApiError("server text", 422, code, details);

describe("diffPreviewState", () => {
  it("AC-82: empty text, text without a hunk and a paste without `diff --git` lines each get their own state", () => {
    expect(diffPreviewState("  \n")).toBe("empty");
    expect(diffPreviewState("just some prose\nwith lines")).toBe("no_hunk");
    expect(diffPreviewState("--- a/a.ts\n+++ b/a.ts\n@@ -1 +1,2 @@\n a\n+b")).toBe("no_header");
    expect(diffPreviewState(CASE.diff)).toBe("ok");
  });

  it("AC-82: CRLF line endings are read as lines, and an `@@` inside a line is not a hunk", () => {
    expect(diffPreviewState(CASE.diff.replace(/\n/g, "\r\n"))).toBe("ok");
    expect(diffPreviewState("diff --git a/a b/a\nx @@ -1 +1 @@")).toBe("no_hunk");
  });
});

describe("diffErrorKey", () => {
  it("AC-82: no readable file, too many files and a too large diff name the diff field; other errors do not", () => {
    expect(diffErrorKey(rejection("validation_error", { reason: "no_readable_file" }))).toBe("caseForm.diffErrors.no_readable_file");
    expect(diffErrorKey(rejection("validation_error", { reason: "too_many_files", max: 5 }))).toBe("caseForm.diffErrors.too_many_files");
    expect(diffErrorKey(rejection("eval_diff_too_large", { limit: 100000 }))).toBe("errors.eval_diff_too_large");
    expect(diffErrorKey(rejection("validation_error", { expectation: 0, reason: "no_hunk_line" }))).toBeNull();
    expect(diffErrorKey(rejection("validation_error"))).toBeNull();
    expect(diffErrorKey(new Error("x"))).toBeNull();
  });
});

describe("request bodies", () => {
  it("AC-81: create leaves an empty PR title and body out and trims the name", () => {
    const v = { ...emptyCaseForm(), name: "  Name ", diff: "d" };
    expect(createBody(v)).toEqual({ name: "Name", kind: "must_find", diff: "d", expectations: v.expectations });
    expect(createBody({ ...v, kind: "must_not_flag", prTitle: "T", prBody: "B" })).toMatchObject({ kind: "must_not_flag", pr_title: "T", pr_body: "B" });
  });

  it("AC-83: update sends the diff and the PR text only when they changed", () => {
    const original = formValueOf(CASE);
    expect(Object.keys(updateBody(original, { ...original, name: "New" })).sort()).toEqual(["expectations", "name", "note"]);
    expect(updateBody(original, { ...original, diff: "x" })).toMatchObject({ diff: "x" });
    expect(updateBody(original, { ...original, prTitle: "T" })).toMatchObject({ pr_title: "T" });
    expect(updateBody({ ...original, prBody: "old" }, { ...original, prBody: "" })).toMatchObject({ pr_body: null });
  });
});

describe("hasUnsavedEdits", () => {
  it("AC-96: is false for the saved values and true for a change in any field", () => {
    const original = formValueOf(CASE);
    expect(hasUnsavedEdits(original, formValueOf(CASE))).toBe(false);
    for (const change of [
      { name: "x" },
      { note: "x" },
      { prTitle: "x" },
      { prBody: "x" },
      { diff: original.diff + "\n" },
      { expectations: [{ ...original.expectations[0]!, end_line: 3 }] },
      { expectations: [...original.expectations, original.expectations[0]!] },
    ]) {
      expect(hasUnsavedEdits(original, { ...original, ...change })).toBe(true);
    }
  });
});
