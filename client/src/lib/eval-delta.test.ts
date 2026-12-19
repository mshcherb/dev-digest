import { describe, it, expect } from "vitest";
import { metricDelta, metricDrops, metricSeries } from "./eval-delta";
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

  it("AC-73: a half point rounds away from zero, so the direction matches the tile text", () => {
    // −0.5 points shows as "−1 pts" (not "0 pts"), so its direction is down
    const d = metricDelta("recall", [run("a", { recall: 0.495 }), run("b", { recall: 0.5 })]);
    expect(d).toMatchObject({ kind: "delta", direction: "down" });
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

describe("metricDrops", () => {
  const pair = (before: number, after: number, over: Parameters<typeof runSummary>[0] = {}, overOld: Parameters<typeof runSummary>[0] = {}) => [
    run("new", { recall: after }, over),
    run("old", { recall: before }, overOld),
  ];

  it("AC-87: 1.9 points is no drop, 2.0 points is one (integer tenths, not floats)", () => {
    expect(metricDrops(pair(0.5, 0.481))).toEqual([]);
    expect(metricDrops(pair(0.5, 0.48))).toEqual([{ metric: "recall", tenths: 20, from: 0.5, to: 0.48 }]);
    // 0.7 − 0.68 is 0.01999999… as a float and must still be 2.0 points.
    expect(metricDrops(pair(0.7, 0.68))).toMatchObject([{ tenths: 20 }]);
    // 0.8 − 0.781 is 0.019000000000000017 as a float and must stay 1.9.
    expect(metricDrops(pair(0.8, 0.781))).toEqual([]);
  });

  it("AC-87: 1.96 points is not rounded up to 2", () => {
    expect(metricDrops(pair(0.5, 0.4804))).toEqual([]);
    expect(metricDrops(pair(0.5, 0.4796))).toMatchObject([{ tenths: 20 }]);
  });

  it("AC-87: a rise, no change and a drop of an older pair are no drop", () => {
    expect(metricDrops(pair(0.5, 0.7))).toEqual([]);
    expect(metricDrops(pair(0.5, 0.5))).toEqual([]);
    const usable = [run("a", { recall: 0.6 }), run("b", { recall: 0.6 }), run("c", { recall: 0.9 })];
    expect(metricDrops(usable)).toEqual([]);
  });

  it("AC-87: different dataset versions, errors in either run and a null value give no drop", () => {
    expect(metricDrops(pair(0.9, 0.5, { dataset_version: "other" }))).toEqual([]);
    expect(metricDrops([run("a", { recall: 0.5, errors: 1 }), run("b", { recall: 0.9 })])).toEqual([]);
    expect(metricDrops([run("a", { recall: 0.5 }), run("b", { recall: 0.9, errors: 1 })])).toEqual([]);
    expect(metricDrops(pair(0.9, 0.5, { status: "completed_with_errors" }))).toEqual([]);
    expect(metricDrops([run("a", { recall: null }), run("b", { recall: 0.9 })])).toEqual([]);
    expect(metricDrops([run("a", { recall: 0.5 })])).toEqual([]);
    expect(metricDrops([])).toEqual([]);
  });

  it("AC-87: every metric that dropped is named", () => {
    const usable = [run("a", { recall: 0.5, precision: 0.2, grounding: 0.9 }), run("b", { recall: 0.8, precision: 0.5, grounding: 0.9 })];
    expect(metricDrops(usable).map((d) => [d.metric, d.tenths])).toEqual([
      ["recall", 300],
      ["precision", 300],
    ]);
  });
});

describe("metricSeries", () => {
  it("M3: values come oldest first, from usable runs that are sent newest first", () => {
    const usable = [run("c", { recall: 0.9 }), run("b", { recall: 0.6 }), run("a", { recall: 0.3 })];
    expect(metricSeries("recall", usable)).toEqual([0.3, 0.6, 0.9]);
  });

  it("M3: a run without a value is left out, never drawn as 0", () => {
    const usable = [run("c", { precision: 0.9 }), run("b", { precision: null }), run("a", { precision: 0.3 })];
    expect(metricSeries("precision", usable)).toEqual([0.3, 0.9]);
  });

  it("M3: fewer than two known values give no series (a line needs two points)", () => {
    expect(metricSeries("recall", [run("a", { recall: 0.5 })])).toEqual([]);
    expect(metricSeries("grounding", [run("a", { grounding: null }), run("b", { grounding: 0.5 })])).toEqual([]);
    expect(metricSeries("recall", [])).toEqual([]);
  });
});
