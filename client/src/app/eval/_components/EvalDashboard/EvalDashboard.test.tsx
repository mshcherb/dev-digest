import { describe, it, expect, afterEach, vi } from "vitest";
import React from "react";
import { act, cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import type { AgentEvalDashboard, AgentEvalDashboardAgent } from "@devdigest/shared";
import { mockApi, renderWithProviders } from "@/test/render";
import { METRICS, runSummary } from "@/test/eval-run-fixture";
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

  it("AC-94: the run table shows recall, precision and grounding as bars with the percentage, and n/a with no bar", async () => {
    const NA = runSummary({ id: "r9", metrics: { ...METRICS, recall: null } });
    show(board([DONE, NA]));
    renderWithProviders(<EvalDashboard />);
    const table = await screen.findByRole("table", { name: "Eval runs" });
    const rows = within(table).getAllByRole("row").slice(1);
    expect(within(rows[0]!).getAllByTestId("metric-bar")).toHaveLength(3);
    expect(within(rows[1]!).getAllByTestId("metric-bar")).toHaveLength(2);
    expect(within(rows[1]!).getByText("n/a")).toBeInTheDocument();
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

const entry = (over: Partial<AgentEvalDashboardAgent> = {}): AgentEvalDashboardAgent => ({
  id: "ag1",
  name: "Security Reviewer",
  provider: "openai",
  model: "gpt-4.1",
  latest: runSummary({
    id: "r-last",
    agent_version: 7,
    started_at: "2026-12-17T10:00:00.000Z",
    metrics: { ...METRICS, recall: 0.8, precision: 0.5, grounding: 0.75, dropped: 3, passed: 4, total: 5 },
  }),
  newer_full: null,
  ...over,
});
const agentLink = (name: string) => screen.getByRole("link", { name: new RegExp(name) });

describe("EvalDashboard: agents", () => {
  it("AC-72: every agent is listed with its model, version, date, recall, precision, grounding and passed X/Y, and opens its eval page", async () => {
    show({
      agents: [entry(), entry({ id: "ag2", name: "General Reviewer", model: "gpt-4.1-mini", latest: null })],
      runs: [DONE],
    });
    renderWithProviders(<EvalDashboard />);
    const first = await screen.findByRole("link", { name: /Security Reviewer/ });
    expect(first).toHaveAttribute("href", "/eval/ag1");
    expect(first).toHaveTextContent("openai / gpt-4.1");
    expect(first).toHaveTextContent("v7 · a1b2c3d4");
    expect(first).toHaveTextContent("Recall 80%");
    expect(first).toHaveTextContent("Precision 50%");
    expect(first).toHaveTextContent("Grounding pass rate 75%");
    expect(first).toHaveTextContent("Passed 4/5");
    expect(agentLink("General Reviewer")).toHaveAttribute("href", "/eval/ag2");
    expect(screen.getByRole("heading", { name: "Agents" })).toBeInTheDocument();
  });

  it("AC-72: the whole card is one link, with no other interactive element inside, and its chevron is decorative", async () => {
    show({ agents: [entry()], runs: [] });
    renderWithProviders(<EvalDashboard />);
    const link = await screen.findByRole("link", { name: /Security Reviewer/ });
    expect(link.tagName).toBe("A");
    expect(link.querySelectorAll("a, button, input, select, textarea, [tabindex]")).toHaveLength(0);
    const chevron = within(link).getByText("›");
    expect(chevron).toHaveAttribute("aria-hidden", "true");
  });

  it("AC-94: the big figures are coloured by threshold and keep their percentage as text", async () => {
    show({ agents: [entry()], runs: [] });
    renderWithProviders(<EvalDashboard />);
    const link = await screen.findByRole("link", { name: /Security Reviewer/ });
    const value = (text: string) => within(link).getByText(text);
    expect(value("80%").style.color).toBe("var(--ok)");
    expect(value("75%").style.color).toBe("var(--warn)");
    expect(value("50%").style.color).toBe("var(--crit)");
  });

  it("AC-94: an n/a figure is text in the muted colour, not a red zero", async () => {
    show({ agents: [entry({ latest: runSummary({ metrics: { ...METRICS, recall: null } }) })], runs: [] });
    renderWithProviders(<EvalDashboard />);
    const link = await screen.findByRole("link", { name: /Security Reviewer/ });
    expect(within(link).getByText("n/a").style.color).toBe("var(--text-muted)");
  });

  it("AC-72: a recall trend line shows when the agent has two finished runs in the dashboard, and not otherwise", async () => {
    const older = runSummary({ id: "o", started_at: "2026-12-10T10:00:00Z", metrics: { ...METRICS, recall: 0.5 } });
    const newer = runSummary({ id: "n", started_at: "2026-12-12T10:00:00Z", metrics: { ...METRICS, recall: 0.9 } });
    show({ agents: [entry(), entry({ id: "ag3", name: "Lonely Agent" })], runs: [older, newer] });
    renderWithProviders(<EvalDashboard />);
    const first = await screen.findByRole("link", { name: /Security Reviewer/ });
    const trend = within(first).getByTestId("recall-trend");
    expect(trend).toHaveAttribute("aria-hidden", "true");
    expect(trend.querySelector("svg")).not.toBeNull();
    expect(within(agentLink("Lonely Agent")).queryByTestId("recall-trend")).toBeNull();
  });

  it("AC-72: an agent that never ran says 'never run', with no figures and no 0%", async () => {
    show({ agents: [entry({ latest: null })], runs: [] });
    renderWithProviders(<EvalDashboard />);
    const link = await screen.findByRole("link", { name: /Security Reviewer/ });
    expect(link).toHaveTextContent("never run");
    expect(link).not.toHaveTextContent(/Recall|0%/);
  });

  it("AC-72: an unknown ratio reads n/a, not 0%", async () => {
    show({ agents: [entry({ latest: runSummary({ metrics: { ...METRICS, recall: null, precision: null, grounding: null } }) })], runs: [] });
    renderWithProviders(<EvalDashboard />);
    const link = await screen.findByRole("link", { name: /Security Reviewer/ });
    expect(link).toHaveTextContent("Recall n/a");
    expect(link).toHaveTextContent("Grounding pass rate n/a");
    expect(link).not.toHaveTextContent("0%");
  });

  it("AC-72: a newer full run that failed is a separate status next to the last finished run's figures", async () => {
    show({ agents: [entry({ newer_full: { id: "r-bad", status: "failed" } })], runs: [] });
    renderWithProviders(<EvalDashboard />);
    const link = await screen.findByRole("link", { name: /Security Reviewer/ });
    expect(link).toHaveTextContent("Newer full run: Failed");
    expect(link).toHaveTextContent("Recall 80%");
  });

  it("AC-72: a newer full run that is running is a separate status", async () => {
    show({ agents: [entry({ newer_full: { id: "r-live", status: "running" } })], runs: [] });
    renderWithProviders(<EvalDashboard />);
    const link = await screen.findByRole("link", { name: /Security Reviewer/ });
    expect(link).toHaveTextContent("Newer full run: Running");
    expect(link).toHaveTextContent("Passed 4/5");
  });

  it("AC-72: an agent without a newer run shows no status line", async () => {
    show({ agents: [entry()], runs: [] });
    renderWithProviders(<EvalDashboard />);
    expect(await screen.findByRole("link", { name: /Security Reviewer/ })).not.toHaveTextContent("Newer full run");
  });

  it("AC-72: a long agent and model name wraps instead of widening the page", async () => {
    show({ agents: [entry({ name: "N".repeat(150), model: "m".repeat(150) })], runs: [] });
    renderWithProviders(<EvalDashboard />);
    const link = await screen.findByRole("link", { name: /N{150}/ });
    expect(link.firstElementChild!.firstElementChild!.children[0]).toHaveStyle({ overflowWrap: "anywhere" });
    expect(link.firstElementChild!.firstElementChild!.children[1]).toHaveStyle({ overflowWrap: "anywhere" });
    expect(link).toHaveStyle({ minWidth: "0" });
  });

  it("AC-74: with no agents the section says so and names the next step", async () => {
    show(board([]));
    renderWithProviders(<EvalDashboard />);
    expect(await screen.findByText("No agents yet.")).toBeInTheDocument();
    expect(screen.getByText(/Create an agent on the Agents page/)).toBeInTheDocument();
  });
});

