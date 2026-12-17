import { describe, it, expect, afterEach, vi } from "vitest";
import React from "react";
import { act, cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import type { AgentEvalDashboard } from "@devdigest/shared";
import { mockApi, renderWithProviders } from "@/test/render";
import { runSummary } from "@/test/eval-run-fixture";
import { EvalDashboard } from "./EvalDashboard";

// The shell (sidebar, palette, shortcuts) is not part of this page's behaviour.
vi.mock("@/components/app-shell", () => ({
  AppShell: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const GET = "GET /eval-dashboard";
const board = (runs: AgentEvalDashboard["runs"]): AgentEvalDashboard => ({ agents: [], runs });
const show = (body: AgentEvalDashboard) => mockApi({ [GET]: () => ({ body }) });

const DONE = runSummary({ id: "r1", agent_name: "General Reviewer" });
const GONE = runSummary({ id: "r2", agent_id: "ag2", agent_name: "Old Agent", agent_deleted: true, started_at: "2026-12-16T09:00:00.000Z" });
const LIVE = runSummary({
  id: "r3",
  agent_name: "Live Agent",
  status: "running",
  metrics: null,
  done: 1,
  case_count: 3,
  finished_at: null,
});

describe("EvalDashboard", () => {
  it("AC-71: lists the runs of all agents with the agent, version, metrics, passed and status columns", async () => {
    show(board([DONE, GONE]));
    renderWithProviders(<EvalDashboard />);
    const table = await screen.findByRole("table", { name: "Eval runs" });
    const headers = within(table).getAllByRole("columnheader").map((h) => h.textContent);
    for (const name of ["Started / Status", "Agent", "Run details", "Recall", "Precision", "Grounding pass rate", "Passed"]) {
      expect(headers).toContain(name);
    }
    const rows = within(table).getAllByRole("row").slice(1);
    expect(rows).toHaveLength(2);
    expect(within(rows[0]!).getByText("General Reviewer")).toBeInTheDocument();
    expect(within(rows[0]!).getByText("v7 · a1b2c3d4")).toBeInTheDocument();
    expect(within(rows[0]!).getByText("1/2")).toBeInTheDocument();
    expect(within(rows[0]!).getByText("100%")).toBeInTheDocument();
    expect(within(rows[0]!).getByText("50%")).toBeInTheDocument();
    expect(within(rows[0]!).getByText("75%")).toBeInTheDocument();
  });

  it("AC-71: a run of a deleted agent is marked and a live agent is not", async () => {
    show(board([DONE, GONE]));
    renderWithProviders(<EvalDashboard />);
    const table = await screen.findByRole("table", { name: "Eval runs" });
    const rows = within(table).getAllByRole("row").slice(1);
    expect(within(rows[1]!).getByText("Old Agent")).toBeInTheDocument();
    expect(within(rows[1]!).getByText("deleted agent")).toBeInTheDocument();
    expect(within(rows[0]!).queryByText("deleted agent")).toBeNull();
  });

  it("AC-71: each row links to its run detail", async () => {
    show(board([DONE, GONE]));
    renderWithProviders(<EvalDashboard />);
    const table = await screen.findByRole("table", { name: "Eval runs" });
    const links = within(table).getAllByRole("link");
    expect(links.map((l) => l.getAttribute("href"))).toEqual(["/eval/runs/r1", "/eval/runs/r2"]);
  });

  it("AC-53: a running row shows its progress, updates and ends without a reload, then polling stops", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    let runs = [LIVE];
    const http = mockApi({ [GET]: () => ({ body: board(runs) }) });
    renderWithProviders(<EvalDashboard />);
    expect(await screen.findByText("1 of 3 cases done")).toBeInTheDocument();

    runs = [{ ...LIVE, done: 2 }];
    await act(() => vi.advanceTimersByTimeAsync(2100));
    expect(await screen.findByText("2 of 3 cases done")).toBeInTheDocument();

    runs = [runSummary({ id: "r3", agent_name: "Live Agent", case_count: 3, done: 3 })];
    await act(() => vi.advanceTimersByTimeAsync(2100));
    await waitFor(() => expect(screen.queryByText(/cases done/)).toBeNull());
    expect(screen.getByText("Completed")).toBeInTheDocument();

    // Polling stops: nothing more is read.
    const reads = http.sent("GET", "/eval-dashboard").length;
    await act(() => vi.advanceTimersByTimeAsync(8000));
    expect(http.sent("GET", "/eval-dashboard")).toHaveLength(reads);
  });

  it("AC-53: a dashboard without a running run does not poll", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const http = show(board([DONE]));
    renderWithProviders(<EvalDashboard />);
    await screen.findByRole("table", { name: "Eval runs" });
    const reads = http.sent("GET", "/eval-dashboard").length;
    await act(() => vi.advanceTimersByTimeAsync(8000));
    expect(http.sent("GET", "/eval-dashboard")).toHaveLength(reads);
  });

  it("AC-74: shows a loading state while the answer is on its way", async () => {
    mockApi({ [GET]: () => new Promise(() => {}) });
    renderWithProviders(<EvalDashboard />);
    expect(await screen.findByText("Loading…")).toBeInTheDocument();
    expect(screen.queryByRole("table")).toBeNull();
  });

  it("AC-74: with no runs it names the next step", async () => {
    show(board([]));
    renderWithProviders(<EvalDashboard />);
    expect(await screen.findByText("No runs yet.")).toBeInTheDocument();
    expect(screen.getByText(/Run the evals of an agent from its Evals tab/)).toBeInTheDocument();
    expect(screen.queryByRole("table")).toBeNull();
  });

  it("AC-74: an error shows our text, never the server's, and Retry reads again", async () => {
    let fail = true;
    const http = mockApi({
      [GET]: () =>
        fail
          ? { status: 500, body: { error: { code: "internal", message: "SERVER TEXT" } } }
          : { body: board([DONE]) },
    });
    renderWithProviders(<EvalDashboard />);
    // The hooks retry a 5xx once before the error shows.
    expect(await screen.findByRole("alert", {}, { timeout: 4000 })).toHaveTextContent("The dashboard could not be loaded.");
    expect(screen.queryByText(/SERVER TEXT/)).toBeNull();
    fail = false;
    const before = http.sent("GET", "/eval-dashboard").length;
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByRole("table", { name: "Eval runs" })).toBeInTheDocument();
    expect(http.sent("GET", "/eval-dashboard").length).toBeGreaterThan(before);
  });
});
