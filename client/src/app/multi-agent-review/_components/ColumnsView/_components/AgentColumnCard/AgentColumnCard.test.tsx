import React from "react";
import { describe, it, expect, afterEach, vi } from "vitest";
import { screen, cleanup, fireEvent, act } from "@testing-library/react";
import { renderWithProviders } from "@/test/render";
import { column, finding } from "@/test/multi-agent-fixtures";
import { AgentColumnCard } from "./AgentColumnCard";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const RAN_AT = "2026-12-24T10:00:00.000Z";

function ringStroke(container: HTMLElement): string | null {
  // CircularScore draws a track circle first and the coloured arc second.
  return container.querySelectorAll("circle")[1]?.getAttribute("stroke") ?? null;
}

function view(col = column("run1", "Security"), onViewTrace = vi.fn()) {
  const out = renderWithProviders(<AgentColumnCard column={col} ranAt={RAN_AT} onViewTrace={onViewTrace} />);
  return { ...out, onViewTrace };
}

describe("AgentColumnCard", () => {
  it("AC-41: the ring is red at 49, amber at 50 and 74, green at 75", () => {
    const expected: [number, string][] = [
      [49, "var(--crit)"],
      [50, "var(--warn)"],
      [74, "var(--warn)"],
      [75, "var(--ok)"],
    ];
    for (const [score, color] of expected) {
      // Each score renders its own card; the arc colour follows the thresholds.
      const { container, unmount } = view(column("run1", "Security", { score }));
      expect(ringStroke(container)).toBe(color);
      unmount();
    }
  });

  it("AC-41: the header shows name, status, duration, cost, findings count and opens the trace", () => {
    const { onViewTrace } = view(
      column("run1", "Security", { duration_ms: 8000, cost_usd: 0.02, findings: [finding("f1"), finding("f2")] }),
    );
    // Name, status badge, duration, cost and the findings count are in the header.
    expect(screen.getByText("Security")).toBeInTheDocument();
    expect(screen.getByText("Done")).toBeInTheDocument();
    expect(screen.getByText("8s")).toBeInTheDocument();
    expect(screen.getByText("$0.020")).toBeInTheDocument();
    expect(screen.getByText("2 findings")).toBeInTheDocument();
    // "View trace" hands the run id to the parent.
    fireEvent.click(screen.getByRole("button", { name: "View trace" }));
    expect(onViewTrace).toHaveBeenCalledWith("run1");
  });

  it("AC-42/C2: running uses duration_ms and ticks on, queued uses ran_at", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-24T10:00:12.000Z"));
    // Running with 5 s since the executor started it.
    const running = view(column("run1", "Security", { status: "running", duration_ms: 5000, score: null }));
    expect(screen.getByText("Running")).toBeInTheDocument();
    expect(screen.getByText("5s")).toBeInTheDocument();
    // Three seconds later the column shows 8 s without a re-read.
    act(() => {
      vi.advanceTimersByTime(3000);
    });
    expect(screen.getByText("8s")).toBeInTheDocument();
    running.unmount();
    // Queued: no duration of its own; 15 s since the multi-agent run started (12 s + the 3 s that ticked).
    view(column("run2", "Style", { status: "queued", duration_ms: null, score: null }));
    expect(screen.getByText("Queued")).toBeInTheDocument();
    expect(screen.getByText("15s")).toBeInTheDocument();
  });

  it("AC-43: failed shows the badge and truncated error with no ring; cancelled shows its badge", () => {
    const long = "boom ".repeat(100);
    const failed = view(column("run1", "Security", { status: "failed", error: long, score: 90, cost_usd: null }));
    // A failed column has no ring, a shortened error and keeps "View trace".
    expect(screen.getByText("Failed")).toBeInTheDocument();
    expect(failed.container.querySelectorAll("circle")).toHaveLength(0);
    const shown = screen.getByText(/boom/);
    expect(shown.textContent?.length).toBeLessThan(long.length);
    expect(screen.getByRole("button", { name: "View trace" })).toBeInTheDocument();
    failed.unmount();
    // Cancelled shows only its badge.
    view(column("run2", "Style", { status: "cancelled", score: null }));
    expect(screen.getByText("Cancelled")).toBeInTheDocument();
  });

  it("AC-44: a done column lists findings with severity, title and file:line, or says there are none", () => {
    const first = view(column("run1", "Security", { findings: [finding("f1", { title: "SQL injection", file: "src/db.ts", start_line: 4, end_line: 4 })] }));
    expect(screen.getByText("SQL injection")).toBeInTheDocument();
    expect(screen.getByText("src/db.ts:4")).toBeInTheDocument();
    first.unmount();
    // No findings: the explicit text.
    view(column("run2", "Style", { findings: [] }));
    expect(screen.getByText("No findings from this agent")).toBeInTheDocument();
  });

  it("AC-60: a hostile title and error are rendered as text, not as HTML", () => {
    const hostile = '<img src=x onerror="alert(1)">';
    const done = view(column("run1", "Security", { findings: [finding("f1", { title: hostile })] }));
    // The markup appears as literal text and creates no element.
    expect(screen.getByText(hostile)).toBeInTheDocument();
    expect(done.container.querySelector("img")).toBeNull();
    done.unmount();
    const failed = view(column("run2", "Style", { status: "failed", error: hostile }));
    expect(screen.getByText(hostile)).toBeInTheDocument();
    expect(failed.container.querySelector("img")).toBeNull();
  });
});
