import { describe, it, expect } from "vitest";
import { runSummary } from "@/test/eval-run-fixture";
import { compareDatasetLabel, compareTile, isUsableRun, selectComparable } from "./helpers";

const early = runSummary({ id: "a", started_at: "2026-12-17T10:00:00.000Z" });
const late = runSummary({ id: "b", started_at: "2026-12-17T11:00:00.000Z" });
const third = runSummary({ id: "c", started_at: "2026-12-17T12:00:00.000Z" });
const failed = runSummary({ id: "f", status: "failed", metrics: null });
const running = runSummary({ id: "r", status: "running" });
const partial = runSummary({ id: "p", scope: "single" });
const other = runSummary({ id: "o", agent_id: "ag2", started_at: "2026-12-17T09:00:00.000Z" });
const runs = [early, late, third, failed, running, partial, other];

describe("selectComparable", () => {
  it("AC-56: zero, one, two and three selections give their own state", () => {
    // Only exactly two usable runs of one agent are ready.
    expect(selectComparable([], runs).state).toBe("none");
    expect(selectComparable(["a"], runs).state).toBe("one");
    expect(selectComparable(["a", "b"], runs).state).toBe("ready");
    expect(selectComparable(["a", "b", "c"], runs).state).toBe("too_many");
  });

  it("AC-56: a failed, running or single-case run is not usable, alone or in a pair", () => {
    // Failed and running runs have no comparable numbers; a single-case run is not a full run.
    for (const id of ["f", "r", "p", "missing"]) {
      expect(selectComparable([id], runs).state).toBe("not_usable");
      expect(selectComparable(["a", id], runs).state).toBe("not_usable");
    }
    expect(isUsableRun(runSummary({ status: "completed_with_errors" }))).toBe(true);
  });

  it("AC-56: runs of two agents are not comparable", () => {
    // One agent per comparison.
    expect(selectComparable(["a", "o"], runs).state).toBe("different_agents");
  });

  it("AC-56: the run that started earlier is old, whatever the order of selection", () => {
    // Selecting the newer run first must not swap the roles.
    expect(selectComparable(["b", "a"], runs)).toEqual({ state: "ready", oldId: "a", newId: "b", agentId: "ag1" });
    expect(selectComparable(["a", "b"], runs)).toEqual({ state: "ready", oldId: "a", newId: "b", agentId: "ag1" });
  });

  it("AC-56: the same id twice is one selection", () => {
    // A double toggle must not read as two runs.
    expect(selectComparable(["a", "a"], runs).state).toBe("one");
  });
});

describe("compareTile", () => {
  const d = (old: number | null, neu: number | null, delta: number | null, reason: "metric_null" | "cost_unknown" | null = null) => ({ old, new: neu, delta, reason });

  it("M5: a ratio rise is up and good, a fall is down and bad, whole points as text", () => {
    expect(compareTile("recall", d(0.8, 0.9, 0.1))).toMatchObject({ from: "80%", value: "90%", delta: "+10 pts", direction: "up", tone: "good" });
    expect(compareTile("recall", d(0.9, 0.7, -0.2))).toMatchObject({ delta: "−20 pts", direction: "down", tone: "bad" });
  });

  it("M5: a change that rounds to 0 pts is neutral, not an arrow up", () => {
    expect(compareTile("precision", d(0.5, 0.504, 0.004))).toMatchObject({ delta: "0 pts", direction: "same", tone: "neutral" });
  });

  it("M5: a cost RISE is bad and a cost fall is good", () => {
    expect(compareTile("cost", d(0.2, 0.5, 0.3))).toMatchObject({ delta: "+$0.300", direction: "up", tone: "bad" });
    expect(compareTile("cost", d(0.5, 0.2, -0.3))).toMatchObject({ delta: "−$0.300", direction: "down", tone: "good" });
  });

  it("M5: a null delta is n/a with its reason and no direction, never 0", () => {
    expect(compareTile("grounding", d(null, 0.8, null, "metric_null"))).toEqual({ from: "n/a", value: "80%", delta: "n/a", direction: null, tone: null, reason: "metric_null" });
  });

  it("M5: an unknown cost shows the known sums as lower bounds and no delta", () => {
    expect(compareTile("cost", d(0.2, 0.5, null, "cost_unknown"))).toMatchObject({ from: "≥ $0.200", value: "≥ $0.500", delta: "n/a", direction: null });
  });
});

describe("compareDatasetLabel", () => {
  it("M5: one dataset version is named once, two are both named", () => {
    expect(compareDatasetLabel("3fa9c1d2eeee", "3fa9c1d2eeee")).toBe("ds 3fa9c1d2");
    expect(compareDatasetLabel("aaaaaaaa11", "bbbbbbbb22")).toBe("ds aaaaaaaa → ds bbbbbbbb");
  });
});
