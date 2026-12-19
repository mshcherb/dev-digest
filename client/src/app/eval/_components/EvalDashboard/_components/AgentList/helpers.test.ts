import { describe, it, expect } from "vitest";
import { METRICS, runSummary } from "@/test/eval-run-fixture";
import { recallTrend } from "./helpers";

const run = (id: string, at: string, recall: number | null, over = {}) =>
  runSummary({ id, started_at: at, metrics: { ...METRICS, recall }, ...over });

describe("recallTrend", () => {
  it("lists the recall of one agent's runs oldest first", () => {
    const runs = [run("c", "2026-12-03T10:00:00Z", 0.9), run("a", "2026-12-01T10:00:00Z", 0.5), run("b", "2026-12-02T10:00:00Z", 0.7)];
    expect(recallTrend(runs, "ag1")).toEqual([0.5, 0.7, 0.9]);
  });

  it("leaves out other agents, running and failed runs and unknown recall (a gap is not 0)", () => {
    const runs = [
      run("a", "2026-12-01T10:00:00Z", 0.5),
      run("b", "2026-12-02T10:00:00Z", 0.6),
      run("x", "2026-12-02T11:00:00Z", 0.1, { agent_id: "other" }),
      run("r", "2026-12-02T12:00:00Z", 0.2, { status: "running" }),
      run("f", "2026-12-02T13:00:00Z", 0.3, { status: "failed" }),
      run("n", "2026-12-02T14:00:00Z", null),
    ];
    expect(recallTrend(runs, "ag1")).toEqual([0.5, 0.6]);
  });

  it("gives no trend for fewer than two points", () => {
    expect(recallTrend([run("a", "2026-12-01T10:00:00Z", 0.5)], "ag1")).toEqual([]);
    expect(recallTrend([], "ag1")).toEqual([]);
  });
});
