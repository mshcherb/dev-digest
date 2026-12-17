import React from "react";
import { describe, it, expect, afterEach } from "vitest";
import { cleanup, screen } from "@testing-library/react";
import type { AgentEvalRunSummary } from "@devdigest/shared";
import { renderWithProviders } from "@/test/render";
import { METRICS, runSummary } from "@/test/eval-run-fixture";
import { DropBanner } from "./DropBanner";

afterEach(cleanup);

const HEADING = "A metric dropped since the previous run";

const run = (id: string, m: Partial<typeof METRICS>, over: Partial<AgentEvalRunSummary> = {}) =>
  runSummary({ id, metrics: { ...METRICS, ...m }, ...over });
const mount = (runs: AgentEvalRunSummary[]) => renderWithProviders(<DropBanner runs={runs} />);

describe("DropBanner", () => {
  it("AC-87: a drop of 2.0 points names the metric, the signed drop and both values", () => {
    mount([run("new", { precision: 0.48 }), run("old", { precision: 0.5 })]);
    const banner = screen.getByRole("region", { name: HEADING });
    expect(banner).toHaveTextContent("Precision fell by 2.0 percentage points (50% to 48%) since the previous run on the same dataset.");
  });

  it("AC-86: a drop reads 'fell by 5.5 percentage points', with no minus sign (no double negative)", () => {
    mount([run("new", { precision: 0.445 }), run("old", { precision: 0.5 })]);
    const text = screen.getByRole("region", { name: HEADING }).textContent ?? "";
    expect(text).toContain("fell by 5.5 percentage points");
    expect(text).not.toMatch(/fell by [−-]/);
  });

  it("AC-86: the banner values add up: 80% to 74.5% falls by 5.5, whole values stay whole, no float noise", () => {
    mount([run("new", { precision: 0.745 }), run("old", { precision: 0.8 })]);
    expect(screen.getByRole("region", { name: HEADING })).toHaveTextContent("fell by 5.5 percentage points (80% to 74.5%)");
    cleanup();
    // 0.7000000000000001 is 70%, not 70.0% or 70.00000000000001%.
    mount([run("new", { precision: 0.7000000000000001 }), run("old", { precision: 0.9 })]);
    expect(screen.getByRole("region", { name: HEADING })).toHaveTextContent("(90% to 70%)");
  });

  it("AC-87: a drop of 1.9 points shows no banner", () => {
    mount([run("new", { precision: 0.481 }), run("old", { precision: 0.5 })]);
    expect(screen.queryByRole("region", { name: HEADING })).toBeNull();
  });

  it("AC-87: no banner for another dataset version, for errors, or for a null value", () => {
    mount([run("new", { precision: 0.1 }, { dataset_version: "other" }), run("old", { precision: 0.9 })]);
    expect(screen.queryByRole("region", { name: HEADING })).toBeNull();
    cleanup();
    mount([run("new", { precision: 0.1, errors: 1 }), run("old", { precision: 0.9 })]);
    expect(screen.queryByRole("region", { name: HEADING })).toBeNull();
    cleanup();
    mount([run("new", { precision: null }), run("old", { precision: 0.9 })]);
    expect(screen.queryByRole("region", { name: HEADING })).toBeNull();
  });

  it("AC-87: two metrics that dropped are both named", () => {
    mount([run("new", { recall: 0.5, grounding: 0.4 }), run("old", { recall: 0.8, grounding: 0.9 })]);
    const banner = screen.getByRole("region", { name: HEADING });
    expect(banner).toHaveTextContent("Recall fell by 30.0 percentage points (80% to 50%)");
    expect(banner).toHaveTextContent("Grounding pass rate fell by 50.0 percentage points (90% to 40%)");
  });
});
