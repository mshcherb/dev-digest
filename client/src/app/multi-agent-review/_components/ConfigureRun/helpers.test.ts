import { describe, it, expect } from "vitest";
import type { AgentRunEstimate, PrMeta } from "@devdigest/shared";
import { canRun, captionFor, pickablePulls, runLabel, totalEstimate } from "./helpers";

const est = (ms: number, cost: number | null = 0.01): AgentRunEstimate => ({
  agent_id: "x",
  est_duration_ms: ms,
  est_cost_usd: cost,
  runs_counted: 3,
});

describe("totalEstimate", () => {
  it("AC-33: 10/10/10/10/5/5 s with at most 4 at once take 15 s", () => {
    // Four start at 0 and end at 10; the two 5 s agents start at 10 and end at 15.
    const total = totalEstimate([10, 10, 10, 10, 5, 5].map((s) => est(s * 1000)));
    expect(total.durationMs).toBe(15_000);
  });

  it("AC-33: up to 4 agents run side by side, the longest one decides", () => {
    expect(totalEstimate([est(3000), est(9000), est(4000)]).durationMs).toBe(9000);
  });

  it("AC-33: costs add up; agents without history and without cost are counted, not summed", () => {
    // Mixed selection: one known cost, one unknown cost, one agent without history.
    const total = totalEstimate([est(2000, 0.5), est(2000, null), undefined]);
    expect(total).toEqual({ durationMs: 2000, costUsd: 0.5, withoutHistory: 1, costUnknown: 1 });
  });

  it("AC-33: nothing known → zero time and no cost", () => {
    expect(totalEstimate([undefined, undefined])).toEqual({
      durationMs: 0,
      costUsd: null,
      withoutHistory: 2,
      costUnknown: 0,
    });
  });
});

describe("captionFor", () => {
  it("AC-32: an estimate shows seconds and cost", () => {
    expect(captionFor(est(12_400, 0.03), false)).toEqual({ kind: "estimate", seconds: 12, costUsd: 0.03 });
  });
  it("AC-64: no entry means no history", () => {
    expect(captionFor(undefined, false)).toEqual({ kind: "noHistory" });
  });
  it("AC-58: a failed estimates request wins over any entry", () => {
    expect(captionFor(est(1000), true)).toEqual({ kind: "unavailable" });
  });
});

describe("runLabel / canRun", () => {
  it("AC-34: label follows the count", () => {
    expect(runLabel(0)).toEqual({ kind: "select" });
    expect(runLabel(1)).toEqual({ kind: "one" });
    expect(runLabel(4)).toEqual({ kind: "many", count: 4 });
  });
  it("AC-31 / AC-30: needs a PR, 1 to 8 agents and no running request", () => {
    expect(canRun(null, 2, false)).toBe(false);
    expect(canRun("p1", 0, false)).toBe(false);
    expect(canRun("p1", 9, false)).toBe(false);
    expect(canRun("p1", 8, false)).toBe(true);
    expect(canRun("p1", 2, true)).toBe(false);
  });
});

describe("pickablePulls", () => {
  const pr = (id: string | null, status: PrMeta["status"]) => ({ id, status, number: 1, title: "t" }) as PrMeta;
  it("AC-31: stale PRs and PRs without an id are not offered", () => {
    const out = pickablePulls([pr("a", "open"), pr("b", "stale"), pr(null, "open"), pr("c", "merged")]);
    expect(out.map((p) => p.id)).toEqual(["a", "c"]);
  });
});
