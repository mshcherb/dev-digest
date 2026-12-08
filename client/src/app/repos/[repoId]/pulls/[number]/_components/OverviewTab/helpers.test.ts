import { describe, it, expect } from "vitest";
import { ApiError } from "@/lib/api";
import {
  describeMissing,
  formatBriefCost,
  generationNoticeOf,
  navTargetOf,
  parseFileRef,
} from "./helpers";

describe("formatBriefCost", () => {
  it("AC-15: formatBriefCost prints tokens as k with one decimal, also below 1 000", () => {
    expect(formatBriefCost(0.004, 6100, 900)).toBe("$0.0040 · 6.1k→0.9k");
    expect(formatBriefCost(1.2, 12345, 1000)).toBe("$1.20 · 12.3k→1.0k");
    expect(formatBriefCost(0.0042, 0, 40)).toBe("$0.0042 · 0.0k→0.0k");
  });
  it("AC-15: tokens round to the nearest 100, halves up", () => {
    expect(formatBriefCost(null, 950, 949)).toBe("1.0k→0.9k");
    expect(formatBriefCost(null, 949, 12350)).toBe("0.9k→12.4k");
    expect(formatBriefCost(null, 50, 49)).toBe("0.1k→0.0k");
  });
  it("AC-16: null cost shows tokens only", () => {
    expect(formatBriefCost(null, 6100, 1900)).toBe("6.1k→1.9k");
  });
});

describe("describeMissing", () => {
  it("AC-18: maps every vocabulary entry to a message line", () => {
    expect(describeMissing({ input: "intent", reason: "outdated" })).toEqual({ key: "intent_outdated" });
    expect(describeMissing({ input: "blast_radius", reason: "partial:index_partial" })).toEqual({
      key: "blast_radius_partial",
      reasonKey: "reason.index_partial",
    });
    expect(describeMissing({ input: "blast_radius", reason: "unavailable:something_new" })).toEqual({
      key: "blast_radius_unavailable",
      reasonRaw: "something_new",
    });
    expect(describeMissing({ input: "spec_document:docs/a:b.md", reason: "too_large" })).toEqual({
      key: "spec_document_too_large",
      path: "docs/a:b.md",
    });
    expect(describeMissing({ input: "section:diff_stats", reason: "budget" })).toEqual({
      key: "section_budget",
      sectionKey: "sectionName.diff_stats",
    });
    expect(describeMissing({ input: "specs", reason: "not_cloned" })).toEqual({ key: "specs_not_cloned" });
    expect(describeMissing({ input: "weird", reason: "x" })).toEqual({
      key: "unknown",
      raw: { input: "weird", reason: "x" },
    });
  });
});

describe("generationNoticeOf", () => {
  const err = (status: number, code: string, details?: unknown) =>
    new ApiError("server text", status, code, details);

  it("AC-76: config_error names the provider and links to Settings", () => {
    expect(generationNoticeOf(err(500, "config_error", { provider: "openrouter" }))).toMatchObject({
      key: "configError",
      provider: "openrouter",
      settingsLink: true,
    });
    expect(generationNoticeOf(err(500, "config_error"))).toMatchObject({
      key: null,
      text: "server text",
      settingsLink: true,
    });
  });
  it("AC-79: one message per cause, with Retry", () => {
    const of = (cause: string) =>
      generationNoticeOf(err(502, "brief_generation_failed", { cause }));
    expect(of("timeout")).toMatchObject({ key: "timeout", retry: true });
    expect(of("provider_error")).toMatchObject({ key: "providerError", retry: true });
    expect(of("invalid_answer")).toMatchObject({ key: "invalidAnswer", retry: true });
  });
  it("AC-80, AC-82, AC-84: validation, in-progress and rate-limit messages", () => {
    expect(generationNoticeOf(err(422, "validation_error"))?.key).toBe("noFiles");
    expect(generationNoticeOf(err(409, "brief_in_progress"))?.key).toBe("inProgress");
    expect(generationNoticeOf(err(429, "rate_limited"))?.key).toBe("rateLimited");
    expect(generationNoticeOf(null)).toBeNull();
  });
});

describe("file references", () => {
  it("AC-58: parseFileRef reads the three forms", () => {
    expect(parseFileRef("src/a.ts")).toEqual({ path: "src/a.ts", line: null });
    expect(parseFileRef("src/a.ts:42")).toEqual({ path: "src/a.ts", line: 42 });
    expect(parseFileRef("src/a.ts:10-20")).toEqual({ path: "src/a.ts", line: 10 });
  });
  it("AC-71: navTargetOf gives not_in_diff for a blast-only path", () => {
    expect(navTargetOf("src/a.ts", 3, ["src/a.ts"])).toEqual({ kind: "diff", file: "src/a.ts", line: 3 });
    expect(navTargetOf("src/other.ts", 3, ["src/a.ts"])).toEqual({ kind: "not_in_diff" });
  });
});
