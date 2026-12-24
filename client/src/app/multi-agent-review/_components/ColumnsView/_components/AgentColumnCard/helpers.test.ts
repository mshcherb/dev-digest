import { describe, it, expect } from "vitest";
import { ERROR_MAX_CHARS, elapsedMs, isLive, truncate } from "./helpers";

describe("AgentColumnCard helpers", () => {
  it("C2: a running column counts on from duration_ms, a queued one from ran_at", () => {
    const now = Date.parse("2026-12-24T10:00:20.000Z");
    // Running: 5 s reported by the server, read 3 s ago -> 8 s.
    expect(elapsedMs({ status: "running", duration_ms: 5000 }, "2026-12-24T10:00:00.000Z", 3000, now)).toBe(8000);
    // Queued: no duration of its own, 20 s since the multi-agent run started.
    expect(elapsedMs({ status: "queued", duration_ms: null }, "2026-12-24T10:00:00.000Z", 3000, now)).toBe(20_000);
    // An unreadable start gives no elapsed time.
    expect(elapsedMs({ status: "queued", duration_ms: null }, "nope", 0, now)).toBeNull();
  });

  it("marks only queued and running as live, and truncates long error text", () => {
    // Ended states show their stored numbers.
    expect(["queued", "running"].map((s) => isLive(s as "queued"))).toEqual([true, true]);
    expect(["done", "failed", "cancelled"].map((s) => isLive(s as "done"))).toEqual([false, false, false]);
    // A short text is unchanged; a long one is cut to the limit with an ellipsis.
    expect(truncate("short")).toBe("short");
    const cut = truncate("x".repeat(ERROR_MAX_CHARS + 50));
    expect(cut.length).toBe(ERROR_MAX_CHARS);
    expect(cut.endsWith("…")).toBe(true);
  });
});
