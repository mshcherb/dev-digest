import { describe, it, expect, afterEach, vi } from "vitest";
import React from "react";
import { cleanup, fireEvent, screen, within } from "@testing-library/react";
import { renderWithProviders } from "@/test/render";
import { runSummary } from "@/test/eval-run-fixture";
import { formatDateTime } from "@/lib/format";
import { RunTable } from "./RunTable";

afterEach(cleanup);

const rowOf = (id: string) => document.querySelector(`tr[data-run-id="${id}"]`) as HTMLElement;

describe("RunTable", () => {
  it("AC-54: a row has start time, status, scope, version, dataset, model, metrics, passed X/Y and cost", () => {
    // Every column of the history is text in one row.
    renderWithProviders(<RunTable runs={[runSummary()]} />);
    const row = within(rowOf("run1"));
    expect(row.getByText("Completed")).toBeInTheDocument();
    expect(row.getByText("Full")).toBeInTheDocument();
    expect(row.getByText("v7 · a1b2c3d4")).toBeInTheDocument();
    expect(row.getByText("ds 3fa9c1d2 · 2 cases")).toBeInTheDocument();
    expect(row.getByText("openai / model-x")).toBeInTheDocument();
    expect(row.getByText("100%")).toBeInTheDocument();
    expect(row.getByText("50%")).toBeInTheDocument();
    expect(row.getByText("75%")).toBeInTheDocument();
    expect(row.getByText("1/2")).toBeInTheDocument();
    expect(row.getByText("$0.012")).toBeInTheDocument();
    for (const name of ["Started", "Status", "Scope", "Version", "Dataset", "Model", "Recall", "Precision", "Grounding pass rate", "Passed", "Cost"]) {
      expect(screen.getByRole("columnheader", { name })).toBeInTheDocument();
    }
    expect(screen.queryByRole("columnheader", { name: "Agent" })).toBeNull();
  });

  it("AC-54: the start time links to the run", () => {
    // The link is named by the start time and points at the run page.
    const run = runSummary();
    renderWithProviders(<RunTable runs={[run]} />);
    const link = screen.getByRole("link", { name: `Open run started ${formatDateTime(run.started_at)}` });
    expect(link).toHaveAttribute("href", "/eval/runs/run1");
  });

  it("AC-43: a null metric reads n/a, a partial cost reads with a lower bound", () => {
    // A failed run has null ratios; an unknown cost is never $0.00.
    const failed = runSummary({
      status: "failed",
      fail_reason: "no_case_scored",
      cost_usd: 0.5,
      cost_complete: false,
      metrics: { ...runSummary().metrics!, recall: null, precision: null, grounding: null },
    });
    renderWithProviders(<RunTable runs={[failed]} />);
    expect(within(rowOf("run1")).getAllByText("n/a")).toHaveLength(3);
    expect(within(rowOf("run1")).getByText("≥ $0.500")).toBeInTheDocument();
    expect(within(rowOf("run1")).getByText("Failed")).toBeInTheDocument();
  });

  it("AC-53: a running row says N of M cases done and has no final metrics", () => {
    // Progress comes from `done` and `case_count`; metrics are null while running.
    const running = runSummary({ status: "running", metrics: null, done: 3, case_count: 8, finished_at: null, duration_ms: null });
    renderWithProviders(<RunTable runs={[running]} />);
    expect(within(rowOf("run1")).getByText("3 of 8 cases done")).toBeInTheDocument();
    expect(within(rowOf("run1")).getByText("Running")).toBeInTheDocument();
  });

  it("AC-53: a finished row does not show progress", () => {
    // Progress text belongs to the running state only.
    renderWithProviders(<RunTable runs={[runSummary()]} />);
    expect(screen.queryByText(/cases done/)).toBeNull();
  });

  it("AC-71: the agent column marks a deleted agent in text", () => {
    // `showAgent` adds the column; a deleted agent keeps its name and gets the mark.
    renderWithProviders(
      <RunTable
        showAgent
        runs={[runSummary(), runSummary({ id: "run2", agent_name: "Old agent", agent_deleted: true })]}
      />,
    );
    expect(screen.getByRole("columnheader", { name: "Agent" })).toBeInTheDocument();
    expect(within(rowOf("run2")).getByText("Old agent")).toBeInTheDocument();
    expect(within(rowOf("run2")).getByText("deleted agent")).toBeInTheDocument();
    expect(within(rowOf("run1")).queryByText("deleted agent")).toBeNull();
  });

  it("AC-56: checkboxes toggle a run and a run that cannot be compared is disabled", () => {
    // The table only reports the toggle; the caller owns the selection.
    const onToggle = vi.fn();
    const failed = runSummary({ id: "run2", status: "failed" });
    renderWithProviders(
      <RunTable
        runs={[runSummary(), failed]}
        selection={{ selected: ["run1"], onToggle, isSelectable: (r) => r.status !== "failed" }}
      />,
    );
    const boxes = screen.getAllByRole("checkbox");
    expect(boxes[0]).toBeChecked();
    expect(boxes[1]).toBeDisabled();
    fireEvent.click(boxes[0]!);
    expect(onToggle).toHaveBeenCalledWith("run1");
  });

  it("NFR-06: an agent name with markup is text, no element is made", () => {
    // `<img onerror>` in a name must not become an element.
    renderWithProviders(<RunTable showAgent runs={[runSummary({ agent_name: "<img src=x onerror=alert(1)><script>x()</script>" })]} />);
    expect(document.querySelector("img")).toBeNull();
    expect(document.querySelector("script")).toBeNull();
    expect(screen.getByText("<img src=x onerror=alert(1)><script>x()</script>")).toBeInTheDocument();
  });
});
