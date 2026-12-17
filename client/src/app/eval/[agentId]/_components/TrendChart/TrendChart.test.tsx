import React from "react";
import { readFileSync } from "node:fs";
import { describe, it, expect, afterEach } from "vitest";
import { cleanup, fireEvent, screen, within } from "@testing-library/react";
import type { AgentEvalRunSummary } from "@devdigest/shared";
import { renderWithProviders } from "@/test/render";
import { METRICS, runSummary } from "@/test/eval-run-fixture";
import { TrendChart } from "./TrendChart";

afterEach(cleanup);

const at = (n: number) => new Date(Date.UTC(2026, 11, 17, 8, n)).toISOString();
const run = (id: string, n: number, m: Partial<typeof METRICS> = {}, over: Partial<AgentEvalRunSummary> = {}) =>
  runSummary({ id, started_at: at(n), metrics: { ...METRICS, ...m }, ...over });
const mount = (runs: AgentEvalRunSummary[]) => renderWithProviders(<TrendChart runs={runs} />);
const segments = (container: HTMLElement, metric?: string) =>
  container.querySelectorAll(`polyline[data-segment]${metric ? `[data-metric="${metric}"]` : ""}`);

const markers = (container: HTMLElement, metric?: string) => container.querySelectorAll(`[data-marker${metric ? `="${metric}"` : ""}]`);

describe("TrendChart: shape of the data", () => {
  it("AC-84: no runs say so and draw nothing; one run is one stop with a marker per metric and no line", () => {
    const { container, unmount } = mount([]);
    expect(screen.getByText("No finished full runs yet, so there is nothing to chart.")).toBeInTheDocument();
    expect(container.querySelector("svg")).toBeNull();
    unmount();
    const one = mount([run("a", 1)]);
    expect(screen.getAllByRole("button")).toHaveLength(1);
    expect(markers(one.container)).toHaveLength(3);
    expect(segments(one.container)).toHaveLength(0);
  });

  it("AC-84: 30 runs are 30 stops, each named with its time and three values", () => {
    mount(Array.from({ length: 30 }, (_, i) => run(`r${i}`, 30 - i)));
    const stops = screen.getAllByRole("button");
    expect(stops).toHaveLength(30);
    expect(stops[0]).toHaveAccessibleName(/^Run of .*: recall 100%, precision 50%, grounding pass rate 75%$/);
  });

  it("AC-84: a null value is a gap with two line segments, not a marker at 0; the axis shows 0% and 100%", () => {
    const runs = [run("e", 5, { recall: 0.8 }), run("d", 4, { recall: 0.7 }), run("c", 3, { recall: null }), run("b", 2, { recall: 0.6 }), run("a", 1, { recall: 0.5 })];
    const { container } = mount(runs);
    expect(segments(container, "recall")).toHaveLength(2);
    expect(markers(container, "recall")).toHaveLength(4);
    expect(screen.getByRole("button", { name: /recall n\/a,/ })).toBeInTheDocument();
    const group = screen.getByRole("group", { name: /Recall, precision and grounding pass rate/ });
    expect(within(group).getByText("0%")).toBeInTheDocument();
    expect(within(group).getByText("100%")).toBeInTheDocument();
  });

  it("AC-84: a point between two nulls stays visible and its run reachable", () => {
    const { container } = mount([run("c", 3, { recall: null }), run("b", 2, { recall: 0.4 }), run("a", 1, { recall: null })]);
    expect(segments(container, "recall")).toHaveLength(0);
    expect(markers(container, "recall")).toHaveLength(1);
    expect(screen.getByRole("button", { name: /recall 40%/ })).toBeInTheDocument();
  });

  it("AC-84: a run whose three metrics are all null is reachable, draws no marker, and says n/a", () => {
    const empty = run("e", 2, { recall: null, precision: null, grounding: null });
    const { container } = mount([empty, run("a", 1)]);
    expect(markers(container)).toHaveLength(3);
    const stop = screen.getByRole("button", { name: /recall n\/a, precision n\/a, grounding pass rate n\/a/ });
    fireEvent.focus(stop);
    const tip = screen.getByRole("tooltip");
    expect(tip).toHaveTextContent("Recalln/a");
    expect(tip).toHaveTextContent("Precisionn/a");
    expect(tip).toHaveTextContent("Grounding pass raten/a");
    expect(tip).toHaveTextContent("Trials1");
  });
});

describe("TrendChart: tooltip", () => {
  const detailed = run("r1", 1, { recall: 0.8 }, { provider: "openai", model: "gpt-4.1", agent_version: 7, fingerprint: "a1b2c3d4e5f6", dataset_version: "3fa9c1d2aabb", case_count: 8, cost_usd: 0.0123, cost_complete: true });
  const stop = () => screen.getByRole("button", { name: /recall 80%/ });

  it("AC-85: focus shows model, prompt version, dataset version, cost and trials and marks the run; blur and Escape close it", () => {
    const { container } = mount([detailed, run("r0", 0)]);
    const button = stop();
    expect(screen.queryByRole("tooltip")).toBeNull();
    expect(container.querySelectorAll("[data-active]")).toHaveLength(0);
    fireEvent.focus(button);
    const tip = screen.getByRole("tooltip");
    expect(button).toHaveAttribute("aria-describedby", tip.id);
    expect(container.querySelectorAll("[data-active]")).toHaveLength(3);
    expect(tip).toHaveTextContent("Modelopenai / gpt-4.1");
    expect(tip).toHaveTextContent("Prompt versionv7 · a1b2c3d4");
    expect(tip).toHaveTextContent("Dataset versionds 3fa9c1d2 · 8 cases");
    expect(tip).toHaveTextContent(/Cost\$0\.01/);
    expect(tip).toHaveTextContent("Trials1");
    expect(tip).toHaveTextContent("Recall80%");
    fireEvent.keyDown(button, { key: "Escape" });
    expect(screen.queryByRole("tooltip")).toBeNull();
    fireEvent.focus(button);
    expect(screen.getByRole("tooltip")).toBeInTheDocument();
    fireEvent.blur(button);
    expect(screen.queryByRole("tooltip")).toBeNull();
    expect(container.querySelectorAll("[data-active]")).toHaveLength(0);
  });

  it("AC-85: hover shows the same values and leaving closes it; an unknown cost is n/a, not $0", () => {
    mount([run("r1", 1, {}, { cost_usd: null, cost_complete: false })]);
    const button = screen.getByRole("button");
    fireEvent.mouseEnter(button);
    const tip = screen.getByRole("tooltip");
    expect(tip).toHaveTextContent("Costn/a");
    expect(tip).toHaveTextContent("Trials1");
    fireEvent.mouseLeave(button);
    expect(screen.queryByRole("tooltip")).toBeNull();
  });

  it("AC-85: metrics with the same value in one run lose nothing: the one stop shows all three", () => {
    mount([run("r1", 1, { recall: 0.5, precision: 0.5, grounding: 0.5 })]);
    expect(screen.getAllByRole("button")).toHaveLength(1);
    fireEvent.focus(screen.getByRole("button"));
    const tip = screen.getByRole("tooltip");
    expect(tip).toHaveTextContent("Recall50%");
    expect(tip).toHaveTextContent("Precision50%");
    expect(tip).toHaveTextContent("Grounding pass rate50%");
  });

  it("AC-85: each of several runs opens its own tooltip", () => {
    mount([run("b", 2, {}, { model: "model-b" }), run("a", 1, {}, { model: "model-a" })]);
    const [first, second] = screen.getAllByRole("button");
    fireEvent.focus(first!);
    expect(screen.getByRole("tooltip")).toHaveTextContent("model-a");
    fireEvent.blur(first!);
    fireEvent.focus(second!);
    expect(screen.getByRole("tooltip")).toHaveTextContent("model-b");
  });
});

describe("TrendChart: dataset changes and cues beyond colour", () => {
  it("AC-86: two dataset versions give one mark and a warning; one version gives neither", () => {
    mount([run("c", 3, {}, { dataset_version: "bbbbbbbb1" }), run("b", 2, {}, { dataset_version: "bbbbbbbb1" }), run("a", 1, {}, { dataset_version: "aaaaaaaa1" })]);
    expect(screen.getAllByRole("img", { name: "Dataset version changed from aaaaaaaa to bbbbbbbb" })).toHaveLength(1);
    expect(screen.getByText(/Warning: these runs used 2 different dataset versions/)).toBeInTheDocument();
    cleanup();
    mount([run("b", 2), run("a", 1)]);
    expect(screen.queryByRole("img")).toBeNull();
    expect(screen.queryByText(/Warning/)).toBeNull();
  });

  it("AC-94: the three lines differ by dash and the legend names the dash and the marker shape", () => {
    const { container } = mount([run("b", 2), run("a", 1)]);
    const dash = (m: string) => container.querySelector(`polyline[data-metric="${m}"]`)!.getAttribute("stroke-dasharray");
    expect(new Set([dash("recall"), dash("precision"), dash("grounding")]).size).toBe(3);
    const legend = screen.getByRole("list", { name: "Lines in the chart" });
    expect(legend).toHaveTextContent("Recall: solid line, circles");
    expect(legend).toHaveTextContent("Precision: dashed line, squares");
    expect(legend).toHaveTextContent("Grounding pass rate: dotted line, triangles");
  });

  it("AC-94: every colour the chart uses is a theme variable defined for both themes", () => {
    const css = readFileSync("src/vendor/ui/styles.css", "utf8");
    const { container } = mount([run("b", 2, {}, { dataset_version: "x" }), run("a", 1)]);
    fireEvent.focus(screen.getAllByRole("button")[0]!);
    const html = container.innerHTML + document.body.innerHTML;
    const names = new Set([...html.matchAll(/var\((--[a-z0-9-]+)\)/g)].map((m) => m[1]!));
    expect(names.size).toBeGreaterThan(4);
    for (const name of names) {
      const defined = css.split(`${name}:`).length - 1;
      expect(defined, name).toBeGreaterThanOrEqual(2);
    }
  });
});
