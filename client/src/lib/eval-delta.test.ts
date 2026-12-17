import { describe, it, expect } from "vitest";
import { metricDelta } from "./eval-delta";
import { METRICS, runSummary } from "@/test/eval-run-fixture";

const run = (id: string, metrics: Partial<typeof METRICS> | null, over: Parameters<typeof runSummary>[0] = {}) =>
  runSummary({ id, metrics: metrics === null ? null : { ...METRICS, ...metrics }, ...over });

describe("metricDelta", () => {
  it("AC-73: the delta is latest minus previous, with its direction", () => {
    const usable = [run("a", { recall: 0.8 }), run("b", { recall: 0.5 })];
    const d = metricDelta("recall", usable);
    expect(d.kind).toBe("delta");
    if (d.kind === "delta") {
      expect(d.value).toBeCloseTo(0.3, 9);
      expect(d.direction).toBe("up");
    }
    expect(metricDelta("recall", [run("a", { recall: 0.5 }), run("b", { recall: 0.8 })])).toMatchObject({ kind: "delta", direction: "down" });
  });

  it("AC-73: a real change of zero is a delta, not a reason", () => {
    expect(metricDelta("precision", [run("a", { precision: 0.5 }), run("b", { precision: 0.5 })])).toEqual({
      kind: "delta",
      value: 0,
      direction: "same",
    });
  });

  it("AC-73: float noise does not leave a delta behind", () => {
    const d = metricDelta("grounding", [run("a", { grounding: 0.3 }), run("b", { grounding: 0.1 })]);
    expect(d).toMatchObject({ kind: "delta", value: 0.2, direction: "up" });
  });

  it("AC-73: no previous run is a reason, with none or one usable run", () => {
    expect(metricDelta("recall", [])).toEqual({ kind: "none", reason: "no_previous_run" });
    expect(metricDelta("recall", [run("a", {})])).toEqual({ kind: "none", reason: "no_previous_run" });
  });

  it("AC-73: runs of different dataset versions have no delta", () => {
    expect(metricDelta("recall", [run("a", {}, { dataset_version: "v2" }), run("b", {})])).toEqual({
      kind: "none",
      reason: "dataset_differs",
    });
  });

  it("AC-73: errors in either run take the delta away, and the reason names which run", () => {
    expect(metricDelta("recall", [run("a", { errors: 1 }), run("b", {})])).toEqual({ kind: "none", reason: "new_has_errors" });
    expect(metricDelta("recall", [run("a", {}), run("b", { errors: 2 })])).toEqual({ kind: "none", reason: "old_has_errors" });
    expect(metricDelta("recall", [run("a", {}, { status: "completed_with_errors" }), run("b", {})])).toEqual({
      kind: "none",
      reason: "new_has_errors",
    });
  });

  it("AC-73: a null value on either side has no delta, never 0", () => {
    expect(metricDelta("recall", [run("a", { recall: null }), run("b", {})])).toEqual({ kind: "none", reason: "metric_null" });
    expect(metricDelta("precision", [run("a", {}), run("b", { precision: null })])).toEqual({ kind: "none", reason: "metric_null" });
    expect(metricDelta("grounding", [run("a", null), run("b", {})])).toEqual({ kind: "none", reason: "metric_null" });
  });

  it("AC-73: only the two newest usable runs count", () => {
    const usable = [run("a", { recall: 0.6 }), run("b", { recall: 0.5 }), run("c", { recall: null })];
    expect(metricDelta("recall", usable)).toMatchObject({ kind: "delta", direction: "up" });
  });
});
