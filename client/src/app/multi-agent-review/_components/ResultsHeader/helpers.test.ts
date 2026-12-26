import { describe, it, expect } from "vitest";
import { headerDurationMs, wholeSeconds } from "./helpers";

describe("ResultsHeader helpers", () => {
  it("AC-54: running counts from ran_at, a settled run shows its stored total, no total stays null", () => {
    const now = Date.parse("2026-12-24T10:00:42.000Z");
    const base = { ran_at: "2026-12-24T10:00:00.000Z" };
    // While running: the time since the start.
    expect(headerDurationMs({ ...base, status: "running", total_duration_ms: null }, now)).toBe(42_000);
    // Settled: the server's wall time, whatever the clock says.
    expect(headerDurationMs({ ...base, status: "done", total_duration_ms: 30_000 }, now)).toBe(30_000);
    // Settled without a total yet (finished_at not set): unknown.
    expect(headerDurationMs({ ...base, status: "partial", total_duration_ms: null }, now)).toBeNull();
    // Whole seconds, null stays null.
    expect(wholeSeconds(30_400)).toBe(30);
    expect(wholeSeconds(null)).toBeNull();
  });
});
