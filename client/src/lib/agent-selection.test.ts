import { describe, it, expect } from "vitest";
import {
  MAX_AGENTS_PER_RUN,
  isOverLimit,
  selectedInListOrder,
  toggleAll,
  toggleId,
} from "./agent-selection";

const IDS = ["a", "b", "c"];

describe("agent selection", () => {
  it("AC-30: 8 agents are allowed, 9 are over the limit", () => {
    // The cap is 8 per request; only a count above it is rejected.
    expect(MAX_AGENTS_PER_RUN).toBe(8);
    expect(isOverLimit(8)).toBe(false);
    expect(isOverLimit(9)).toBe(true);
    expect(isOverLimit(0)).toBe(false);
  });

  it("AC-68: toggleAll selects everything, then clears when everything is selected", () => {
    // Partly selected → all selected.
    expect([...toggleAll(IDS, new Set(["a"]))]).toEqual(IDS);
    // All selected → none.
    expect(toggleAll(IDS, new Set(IDS)).size).toBe(0);
    // An empty list stays empty.
    expect(toggleAll([], new Set()).size).toBe(0);
  });

  it("toggleId adds and removes one id without touching the input", () => {
    const start = new Set(["a"]);
    // Adding leaves the original set unchanged.
    expect([...toggleId(start, "b")].sort()).toEqual(["a", "b"]);
    expect([...start]).toEqual(["a"]);
    // Removing an existing id.
    expect(toggleId(start, "a").size).toBe(0);
  });

  it("selectedInListOrder follows the list, not the click order", () => {
    // Selected in the order c, a — the request must be a, c.
    expect(selectedInListOrder(IDS, new Set(["c", "a"]))).toEqual(["a", "c"]);
    // Ids that are no longer in the list are dropped.
    expect(selectedInListOrder(IDS, new Set(["zzz", "b"]))).toEqual(["b"]);
  });
});
