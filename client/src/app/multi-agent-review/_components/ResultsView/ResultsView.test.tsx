import React from "react";
import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import { screen, cleanup, fireEvent, waitFor } from "@testing-library/react";
import type { MultiAgentRun } from "@devdigest/shared";
import { mockApi, renderWithProviders } from "@/test/render";
import { column, conflict, finding, group, multiRun } from "@/test/multi-agent-fixtures";

const push = vi.fn();
const replace = vi.fn();
let query = "";
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push, replace }),
  usePathname: () => "/multi-agent-review/m1",
  useSearchParams: () => new URLSearchParams(query),
}));

// jsdom has no EventSource: only the SSE stream is stubbed, the trace comes through the real hook.
vi.mock("@/lib/hooks/reviews", async () => {
  const actual = await vi.importActual<typeof import("@/lib/hooks/reviews")>("@/lib/hooks/reviews");
  return { ...actual, useRunEvents: () => ({ events: [], running: true }) };
});

// `override` replaces the run query for the states that are slow or awkward to reach over HTTP.
let override: (() => unknown) | null = null;
vi.mock("@/lib/hooks/multi-agent", async () => {
  const actual = await vi.importActual<typeof import("@/lib/hooks/multi-agent")>("@/lib/hooks/multi-agent");
  return { ...actual, useMultiAgentRun: (id: string) => (override ? override() : actual.useMultiAgentRun(id)) };
});

import { ApiError } from "@/lib/api";
import { ResultsView } from "./ResultsView";

beforeEach(() => {
  push.mockClear();
  replace.mockClear();
  query = "";
  override = null;
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const REFETCH = vi.fn();
function queryState(over: Record<string, unknown>) {
  return { data: undefined, isError: false, error: null, refetch: REFETCH, ...over };
}

const RUN: MultiAgentRun = multiRun({
  columns: [
    column("run1", "Security", { findings: [finding("f1", { title: "SQL injection" }, "Security", "run1")] }),
    column("run2", "Style", { findings: [finding("f2", { title: "Unsafe query" }, "Style", "run2")] }),
  ],
  conflicts: [
    conflict({ title: "Agreed row", is_conflict: false }),
    conflict({ title: "Split row", line: 30, end_line: 30, is_conflict: true }),
  ],
  groups: [group("g-f1", ["f1", "f2"], [{ runId: "run1", name: "Security" }, { runId: "run2", name: "Style" }])],
});

function http(run: MultiAgentRun = RUN) {
  return mockApi({
    "GET /multi-agent-runs/m1": () => ({ body: run }),
    "GET /pulls/pr1/eval-cases": () => ({ body: { cases: [] } }),
  });
}

describe("ResultsView", () => {
  it("AC-55: a skeleton on first load, an error with Retry, and the data kept with a notice when a refresh fails", () => {
    // First load: the skeleton.
    override = () => queryState({});
    const first = renderWithProviders(<ResultsView multiRunId="m1" />);
    expect(screen.getByRole("status", { name: "Loading the multi-agent review…" })).toBeInTheDocument();
    first.unmount();
    // A 500 with no data: error state; Retry reads again.
    override = () => queryState({ isError: true, error: new ApiError("boom", 500, "internal") });
    const failed = renderWithProviders(<ResultsView multiRunId="m1" />);
    expect(screen.getByText("Could not load the multi-agent review")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(REFETCH).toHaveBeenCalledTimes(1);
    failed.unmount();
    // A failed re-read after data was shown: the columns stay and the notice appears.
    override = () => queryState({ data: RUN, isError: true, error: new Error("net") });
    renderWithProviders(<ResultsView multiRunId="m1" />);
    expect(screen.getByText("Could not refresh")).toBeInTheDocument();
    expect(screen.getByText("SQL injection")).toBeInTheDocument();
  });

  it("AC-38: an unknown run shows 'Multi-agent run not found' with a link to Configure run", async () => {
    // The stub answers 404 for any unlisted route.
    mockApi({});
    renderWithProviders(<ResultsView multiRunId="nope" />);
    expect(await screen.findByText("Multi-agent run not found")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Configure run" })).toHaveAttribute("href", "/multi-agent-review/new");
  });

  it("AC-69: a run with no columns shows the message and Start new review", async () => {
    http(multiRun({ columns: [], agent_count: 0 }));
    renderWithProviders(<ResultsView multiRunId="m1" />);
    expect(await screen.findByText("No agent runs left in this review")).toBeInTheDocument();
    // No view, no strip.
    expect(screen.queryByTestId("columns-strip")).toBeNull();
    fireEvent.click(screen.getAllByRole("button", { name: "Start new review" }).at(-1)!);
    expect(push).toHaveBeenCalledWith("/multi-agent-review/new?pr=pr1");
  });

  it("AC-56: switching Columns and Tabs keeps the conflicts filter and the expanded group", async () => {
    http();
    renderWithProviders(<ResultsView multiRunId="m1" />);
    // Columns first: the strip is shown.
    expect(await screen.findByTestId("columns-strip")).toBeInTheDocument();
    // Turn the filter on and expand the group.
    fireEvent.click(screen.getByRole("switch", { name: "Show only conflicts" }));
    fireEvent.click(screen.getByRole("button", { name: "Show every agent's finding" }));
    const kept = () => {
      expect(screen.getByRole("switch", { name: "Show only conflicts" })).toHaveAttribute("aria-checked", "true");
      expect(screen.queryByText("Agreed row")).toBeNull();
      expect(screen.getByText("Split row")).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Hide the originals" })).toBeInTheDocument();
    };
    kept();
    // Tabs: the tab strip replaces the columns, the same run and settings stay.
    fireEvent.click(screen.getByRole("button", { name: "Tabs" }));
    expect(screen.queryByTestId("columns-strip")).toBeNull();
    expect(screen.getByRole("button", { name: "Security · 80" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "#7 Add login" })).toBeInTheDocument();
    kept();
    // Back to Columns: still kept.
    fireEvent.click(screen.getByRole("button", { name: "Columns" }));
    expect(screen.getByTestId("columns-strip")).toBeInTheDocument();
    kept();
  });

  it("AC-51/AC-53: ?trace opens the drawer on the log tab with Stop run for a running column; Stop cancels that run only", async () => {
    query = "trace=run2";
    const run = multiRun({
      status: "running",
      finished_at: null,
      total_duration_ms: null,
      columns: [column("run1", "Security"), column("run2", "Style", { status: "running", score: null, duration_ms: 3000 })],
    });
    const api = mockApi({
      "GET /multi-agent-runs/m1": () => ({ body: run }),
      "GET /runs/run2/trace": () => ({ status: 404, body: { error: { code: "not_found", message: "no trace" } } }),
      "POST /runs/run2/cancel": () => ({ body: { ok: true } }),
    });
    renderWithProviders(<ResultsView multiRunId="m1" />);
    // The drawer is titled with the column's agent and offers Stop run (the run is live).
    const stop = await screen.findByRole("button", { name: "Stop run" });
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    fireEvent.click(stop);
    // One cancel, for run2 only.
    await waitFor(() => expect(api.sent("POST", "/runs/run2/cancel")).toHaveLength(1));
    expect(api.requests.filter((r) => r.path.endsWith("/cancel"))).toHaveLength(1);
    // Closing removes the trace parameter from the URL.
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(replace).toHaveBeenCalledWith("/multi-agent-review/m1");
  });

  it("AC-51: a drawer opened from a column stays open when a re-read fails", () => {
    query = "trace=run1";
    // Data shown, then a failed re-read flips the query to an error state with the same data.
    override = () => queryState({ data: RUN, isError: true, error: new Error("net") });
    http();
    renderWithProviders(<ResultsView multiRunId="m1" />);
    expect(screen.getByText("Could not refresh")).toBeInTheDocument();
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });
});
