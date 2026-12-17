import { describe, it, expect } from "vitest";
import { AXIS_TICKS, buildTrend, CHART, planChangeLabels, yOfRatio, type TrendRun } from "./trend-geometry";

const run = (id: string, minute: number, v: number | null, dataset = "d1", over: Partial<NonNullable<TrendRun["metrics"]>> = {}): TrendRun => ({
  id,
  started_at: new Date(Date.UTC(2026, 11, 17, 10, minute)).toISOString(),
  dataset_version: dataset,
  metrics: { recall: v, precision: 0.5, grounding: 0.5, tp: 0, must_find_total: 0, fp: 0, kept: 0, dropped: 0, duplicates: 0, unlabelled: 0, passed: 0, scored: 0, errors: 0, total: 0, ...over },
});

describe("trend geometry", () => {
  it("AC-84: runs are laid out oldest to newest from a newest-first list, x grows with time", () => {
    const t = buildTrend([run("c", 30, 0.3), run("a", 10, 0.1), run("b", 20, 0.2)]);
    expect(t.runs.map((r) => r.id)).toEqual(["a", "b", "c"]);
    expect(t.columns[0]).toBeLessThan(t.columns[1]!);
    expect(t.columns[1]).toBeLessThan(t.columns[2]!);
  });

  it("AC-84: the axis is 0 to 100 percent whatever the data, 0 at the bottom and 100 at the top", () => {
    expect(yOfRatio(0)).toBe(CHART.height - CHART.bottom);
    expect(yOfRatio(1)).toBe(CHART.top);
    expect(yOfRatio(0.5)).toBeCloseTo((CHART.top + CHART.height - CHART.bottom) / 2, 9);
    expect(AXIS_TICKS[0]).toBe(0);
    expect(AXIS_TICKS[AXIS_TICKS.length - 1]).toBe(100);
    // Values of 0.8 to 0.9 do not zoom the axis.
    const t = buildTrend([run("a", 1, 0.8), run("b", 2, 0.9)]);
    expect(t.points.find((p) => p.metric === "recall" && p.index === 0)!.y).toBe(yOfRatio(0.8));
  });

  it("AC-84: a null value splits the line into two segments and is not a point at 0", () => {
    const t = buildTrend([run("e", 5, 0.8), run("d", 4, 0.7), run("c", 3, null), run("b", 2, 0.6), run("a", 1, 0.5)]);
    const recall = t.segments.filter((s) => s.metric === "recall");
    expect(recall.map((s) => s.points.length)).toEqual([2, 2]);
    expect(t.points.filter((p) => p.metric === "recall")).toHaveLength(4);
    expect(t.points.some((p) => p.metric === "recall" && p.ratio === 0)).toBe(false);
  });

  it("AC-84: a point between two nulls has a marker and no segment", () => {
    const t = buildTrend([run("c", 3, null), run("b", 2, 0.4), run("a", 1, null)]);
    expect(t.segments.filter((s) => s.metric === "recall")).toEqual([]);
    expect(t.points.filter((p) => p.metric === "recall")).toHaveLength(1);
  });

  it("AC-84: no runs, one run and more than 30 runs", () => {
    expect(buildTrend([])).toMatchObject({ runs: [], points: [], segments: [], datasetChanges: [] });
    const one = buildTrend([run("a", 1, 0.5)]);
    expect(one.points).toHaveLength(3);
    expect(one.segments).toEqual([]);
    expect(Number.isFinite(one.columns[0])).toBe(true);
    const many = buildTrend(Array.from({ length: 40 }, (_, i) => run(`r${i}`, 40 - i, 0.5)));
    expect(many.runs).toHaveLength(30);
    // The 30 newest are kept (the list is newest first).
    expect(many.runs[29]!.id).toBe("r0");
  });

  it("AC-86: a change of dataset version is marked between the two runs", () => {
    const t = buildTrend([run("c", 3, 0.5, "d2"), run("b", 2, 0.5, "d2"), run("a", 1, 0.5, "d1")]);
    expect(t.datasetChanges).toHaveLength(1);
    expect(t.datasetChanges[0]).toMatchObject({ index: 1, from: "d1", to: "d2" });
    expect(t.datasetChanges[0]!.x).toBeGreaterThan(t.columns[0]!);
    expect(t.datasetChanges[0]!.x).toBeLessThan(t.columns[1]!);
    expect(buildTrend([run("b", 2, 0.5), run("a", 1, 0.5)]).datasetChanges).toEqual([]);
  });

  it("AC-84: the click strips of 30 runs touch without overlap or gap and cover the whole plot", () => {
    for (const n of [1, 2, 7, 30]) {
      const t = buildTrend(Array.from({ length: n }, (_, i) => run(`r${i}`, n - i, 0.5)));
      expect(t.hitAreas).toHaveLength(n);
      expect(t.hitAreas[0]!.from).toBe(CHART.left);
      expect(t.hitAreas[n - 1]!.to).toBe(CHART.width - CHART.right);
      t.hitAreas.forEach((a, i) => {
        expect(a.to).toBeGreaterThan(a.from);
        expect(t.columns[i]!).toBeGreaterThanOrEqual(a.from);
        expect(t.columns[i]!).toBeLessThanOrEqual(a.to);
        if (i > 0) expect(a.from).toBeCloseTo(t.hitAreas[i - 1]!.to, 9);
      });
    }
  });
});

describe("trend geometry: coinciding markers and change labels", () => {
  it("AC-84: equal values of one run get different marker x, true y, and the lines keep the run's x", () => {
    // 50 / 50 / 50: three markers on one spot would hide two of them.
    const t = buildTrend([run("a", 1, 0.5)]);
    const xs = t.points.map((p) => p.markerX);
    expect(new Set(xs).size).toBe(3);
    expect(t.points.every((p) => p.y === yOfRatio(0.5))).toBe(true);
    expect(t.points.every((p) => p.x === t.columns[0])).toBe(true);
    // Centred on the run, in the order recall, precision, grounding.
    expect(xs[0]! < xs[1]! && xs[1]! < xs[2]!).toBe(true);
    expect((xs[0]! + xs[2]!) / 2).toBeCloseTo(t.columns[0]!, 9);
  });

  it("AC-84: markers that do not overlap stay on the run's x; two that do are moved apart", () => {
    const apart = buildTrend([run("a", 1, 0.9, "d1", { precision: 0.5, grounding: 0.1 })]);
    expect(apart.points.every((p) => p.markerX === p.x)).toBe(true);
    const two = buildTrend([run("a", 1, 0.5, "d1", { precision: 0.5, grounding: 0.1 })]);
    const [recall, precision, grounding] = two.points;
    expect(recall!.markerX).not.toBe(precision!.markerX);
    expect(grounding!.markerX).toBe(grounding!.x);
  });

  it("AC-86: close dataset changes never print over each other; every change keeps its mark", () => {
    // 30 runs, a change every second run: the 15 marks are 2 columns apart.
    const runs = Array.from({ length: 30 }, (_, i) => run(`r${i}`, 30 - i, 0.5, `ds${Math.floor((29 - i) / 2)}xxxxxxxx`));
    const t = buildTrend(runs);
    expect(t.datasetChanges).toHaveLength(14);
    const plan = planChangeLabels(t.datasetChanges, { full: "Dataset changed", short: (c) => `ds ${c.to.slice(0, 4)}` }, 6.6);
    expect(plan).toHaveLength(14);
    const printed = plan.filter((l) => l.text);
    expect(printed.length).toBeGreaterThan(0);
    for (let i = 1; i < printed.length; i++) {
      const a = printed[i - 1]!;
      const b = printed[i]!;
      const right = a.change.x + (a.text!.length * 6.6) / 2;
      const left = b.change.x - (b.text!.length * 6.6) / 2;
      expect(left).toBeGreaterThanOrEqual(right);
    }
  });

  it("AC-86: a lone change keeps the full text; a text that does not fit gives way to the short one", () => {
    const change = (x: number) => ({ index: 1, x, from: "aaaa1111", to: "bbbb2222" });
    expect(planChangeLabels([change(400)], { full: "Dataset changed", short: () => "ds bbbb" }, 6.6)[0]!.text).toBe("Dataset changed");
    const two = planChangeLabels([change(300), { ...change(350), index: 2 }], { full: "Dataset changed", short: () => "ds bbbb" }, 6.6);
    expect(two.map((l) => l.text)).toEqual(["Dataset changed", null]);
  });
});
