import { describe, it, expect, afterEach, vi } from "vitest";
import React from "react";
import { cleanup, fireEvent, screen, within } from "@testing-library/react";
import { renderWithProviders } from "@/test/render";
import { runSummary } from "@/test/eval-run-fixture";
import { formatDateTime, formatDateTimeShort } from "@/lib/format";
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
    // Scope, version, dataset and model share one compact column (see the next test).
    for (const name of ["Started / Status", "Run details", "Recall", "Precision", "Grounding pass rate", "Passed", "Cost"]) {
      expect(screen.getByRole("columnheader", { name })).toBeInTheDocument();
    }
    expect(screen.queryByRole("columnheader", { name: "Agent" })).toBeNull();
  });

  it("AC-54: version, scope and dataset stay whole on their own lines, the model wraps and is never cut", () => {
    // Two runs that differ in version or dataset must be told apart without hovering.
    renderWithProviders(<RunTable runs={[runSummary()]} />);
    const cell = within(rowOf("run1")).getByText("openai / model-x").closest("td")!;
    const lines = Array.from(cell.children) as HTMLElement[];
    expect(lines.map((l) => l.textContent)).toEqual([
      "Version: v7 · a1b2c3d4 · Scope: Full",
      "Dataset: ds 3fa9c1d2 · 2 cases",
      "Model: openai / model-x",
    ]);
    expect(lines[0]!.style.textOverflow).toBe("");
    expect(lines[1]!.style.textOverflow).toBe("");
    expect(lines[2]).toHaveAttribute("title", "openai / model-x");
    expect(lines[2]).toHaveStyle({ whiteSpace: "normal", maxWidth: "150px" });
  });

  it("AC-54: the status and the progress stand under the start time in one cell", () => {
    // Status is not a column of its own: the width goes to the metrics.
    const running = runSummary({ status: "running", metrics: null, done: 3, case_count: 8, finished_at: null, duration_ms: null });
    renderWithProviders(<RunTable runs={[running]} />);
    const cell = within(rowOf("run1")).getByRole("link").closest("td")!;
    expect(within(cell).getByText("Running")).toBeInTheDocument();
    expect(within(cell).getByText("3 of 8 cases done")).toBeInTheDocument();
    expect(screen.queryByRole("columnheader", { name: "Status" })).toBeNull();
  });

  it("AC-54: the numeric cells and their headers are right-aligned and do not wrap", () => {
    renderWithProviders(<RunTable runs={[runSummary()]} />);
    const cost = within(rowOf("run1")).getByText("$0.012");
    expect(cost).toHaveStyle({ textAlign: "right", whiteSpace: "nowrap" });
    expect(screen.getByRole("columnheader", { name: "Cost" })).toHaveStyle({ textAlign: "right" });
  });

  it("AC-54: the start time is short in the cell and whole in the title", () => {
    // No seconds in the cell: the width is for the metrics.
    const run = runSummary();
    renderWithProviders(<RunTable runs={[run]} />);
    const link = screen.getByRole("link");
    expect(link).toHaveTextContent(formatDateTimeShort(run.started_at));
    expect(link.textContent).not.toBe(formatDateTime(run.started_at));
    expect(link).toHaveAttribute("title", formatDateTime(run.started_at));
  });

  it("AC-54: a table wider than its box scrolls inside a focusable, named region", () => {
    // Keyboard users must be able to scroll it.
    renderWithProviders(<RunTable runs={[runSummary()]} />);
    const region = screen.getByRole("region", { name: "Eval runs" });
    expect(region).toHaveAttribute("tabindex", "0");
    expect(region).toContainElement(screen.getByRole("table", { name: "Eval runs" }));
    expect(region).toHaveStyle({ overflowX: "auto" });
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
