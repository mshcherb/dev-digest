import { describe, it, expect } from "vitest";
import { drawerStatus, matchingLines, splitMatches } from "./helpers";

describe("prompt search helpers", () => {
  it("keeps only the matching lines, ignoring case", () => {
    expect(matchingLines("Alpha\nbeta\nALPHABET", "alpha")).toEqual([
      { number: 1, text: "Alpha" },
      { number: 3, text: "ALPHABET" },
    ]);
    expect(matchingLines("a\nb", "")).toEqual([
      { number: 1, text: "a" },
      { number: 2, text: "b" },
    ]);
  });

  it("splits a line around every match", () => {
    expect(splitMatches("xAbyab", "ab")).toEqual([
      { text: "x", match: false },
      { text: "Ab", match: true },
      { text: "y", match: false },
      { text: "ab", match: true },
    ]);
  });
});

describe("drawerStatus", () => {
  it("maps run-history and CI vocabularies to done, failed or cancelled", () => {
    // Done-like states of both vocabularies read as done.
    expect(["done", "succeeded", "no_findings"].map(drawerStatus)).toEqual(["done", "done", "done"]);
    expect(drawerStatus("failed")).toBe("failed");
    expect(drawerStatus("cancelled")).toBe("cancelled");
  });

  it("gives undefined for live, unknown and missing states", () => {
    // The drawer then falls back to its own running/completed logic.
    expect([drawerStatus("running"), drawerStatus("queued"), drawerStatus(null), drawerStatus(undefined)]).toEqual([
      undefined,
      undefined,
      undefined,
      undefined,
    ]);
  });
});
