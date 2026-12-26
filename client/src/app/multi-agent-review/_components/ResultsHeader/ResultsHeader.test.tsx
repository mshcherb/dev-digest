import React from "react";
import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import { screen, cleanup, fireEvent, act } from "@testing-library/react";
import { renderWithProviders } from "@/test/render";
import { multiRun } from "@/test/multi-agent-fixtures";

const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push, replace: vi.fn() }) }));

import { ResultsHeader } from "./ResultsHeader";

beforeEach(() => push.mockClear());
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("ResultsHeader", () => {
  it("AC-54: shows #number title, the totals line, the toggle and Start new review", () => {
    const onModeChange = vi.fn();
    renderWithProviders(<ResultsHeader run={multiRun()} mode="columns" onModeChange={onModeChange} />);
    // PR number and title.
    expect(screen.getByRole("heading", { name: "#7 Add login" })).toBeInTheDocument();
    // "<N> agents · parallel fan-out · <s>s · $<cost>" with the stored wall time (30 s) and cost.
    expect(screen.getByText("2 agents · parallel fan-out · 30s · $0.040")).toBeInTheDocument();
    // Columns is the pressed mode; Tabs asks the parent to switch.
    expect(screen.getByRole("button", { name: "Columns" })).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(screen.getByRole("button", { name: "Tabs" }));
    expect(onModeChange).toHaveBeenCalledWith("tabs");
  });

  it("AC-37: Start new review opens Configure run with this run's PR", () => {
    renderWithProviders(<ResultsHeader run={multiRun({ pr_id: "pr-42" })} mode="tabs" onModeChange={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: "Start new review" }));
    expect(push).toHaveBeenCalledWith("/multi-agent-review/new?pr=pr-42");
  });

  it("AC-54: while running the time counts from ran_at and ticks every second", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-24T10:00:05.000Z"));
    const run = multiRun({ status: "running", finished_at: null, total_duration_ms: null, total_cost_usd: null });
    renderWithProviders(<ResultsHeader run={run} mode="columns" onModeChange={() => {}} />);
    // 5 s since ran_at; the cost is unknown, shown as a dash and never as $0.00.
    expect(screen.getByText("2 agents · parallel fan-out · 5s · —")).toBeInTheDocument();
    // Two seconds later it shows 7 s without any new data.
    act(() => {
      vi.advanceTimersByTime(2000);
    });
    expect(screen.getByText("2 agents · parallel fan-out · 7s · —")).toBeInTheDocument();
  });
});
