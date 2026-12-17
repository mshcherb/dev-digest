import { describe, it, expect } from "vitest";
import { runSummary } from "@/test/eval-run-fixture";
import { isUsableRun, selectComparable } from "./helpers";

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
