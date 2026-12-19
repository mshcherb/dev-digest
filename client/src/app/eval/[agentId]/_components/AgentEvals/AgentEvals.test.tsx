import React from "react";
import { describe, it, expect, afterEach, vi } from "vitest";
import { act, cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import type { Agent, AgentEvalCaseRow, AgentEvalRunSummary } from "@devdigest/shared";
import { mockApi, renderWithProviders, type ApiReply } from "@/test/render";
import { METRICS, runSummary } from "@/test/eval-run-fixture";
import { AgentEvals } from "./AgentEvals";

// The shell (sidebar, palette, shortcuts) is not part of this page's behaviour.
vi.mock("@/components/app-shell", () => ({
  AppShell: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const AGENT: Agent = {
  id: "ag1",
  name: "Security Reviewer",
  description: "d",
  provider: "openai",
  model: "gpt-4.1",
  system_prompt: "You review.",
  output_schema: null,
  strategy: "single-pass",
  ci_fail_on: "critical",
  repo_intel: true,
  enabled: true,
  version: 1,
};

const CASE: AgentEvalCaseRow = {
  id: "c1",
  agent_id: "ag1",
  name: "Null check",
  kind: "must_find",
  state: "confirmed",
  note: null,
  pr: { number: 7, title: "PR title", author: "ann" },
  expectations: [{ file: "src/a.ts", start_line: 2, end_line: 2, severity: null, category: null, title: null }],
  provenance: null,
  content_hash: "h",
  created_at: "2026-12-17T10:00:00Z",
  updated_at: "2026-12-17T10:00:00Z",
  latest: null,
};

const run = (id: string, started: string, over: Partial<AgentEvalRunSummary> = {}) =>
  runSummary({ id, agent_id: "ag1", started_at: started, ...over });
const withMetrics = (m: Partial<typeof METRICS>) => ({ metrics: { ...METRICS, ...m } });

const err = (status: number, code: string): ApiReply => ({ status, body: { error: { code, message: "SERVER TEXT" } } });

interface World {
  runs: AgentEvalRunSummary[];
  usable?: AgentEvalRunSummary[];
  newer?: { id: string; status: AgentEvalRunSummary["status"] } | null;
  cases?: AgentEvalCaseRow[];
}

function server(world: World, extra: Record<string, () => ApiReply | Promise<ApiReply>> = {}) {
  return mockApi({
    "GET /agents/ag1": () => ({ body: AGENT }),
    "GET /agents/ag1/eval-runs": () => ({ body: { runs: world.runs, usable: world.usable ?? [], newer_full: world.newer ?? null } }),
    "GET /agents/ag1/eval-cases": () => {
      const cases = world.cases ?? [CASE];
      return { body: { cases, confirmed: cases.filter((c) => c.state === "confirmed").length, passing: 0 } };
    },
    "POST /agents/ag1/eval-runs": () => ({ status: 202, body: { run_id: "new" } }),
    ...extra,
  });
}

const mount = (agentId = "ag1") => renderWithProviders(<AgentEvals agentId={agentId} />);
const tile = (name: string) => screen.getByRole("group", { name });
const tick = () => act(() => new Promise<void>((r) => setTimeout(r, 30)));

const PREV = run("r-prev", "2026-12-16T10:00:00.000Z", withMetrics({ recall: 0.5, precision: 0.5, grounding: 0.9 }));
const LATEST = run("r-last", "2026-12-17T10:00:00.000Z", withMetrics({ recall: 0.8, precision: 0.4, grounding: 0.9, dropped: 3, passed: 4, total: 5 }));

describe("AgentEvals: title and tiles", () => {
  it("AC-73: the title names the agent and its model, and a link goes back to all agents", async () => {
    server({ runs: [LATEST, PREV], usable: [LATEST, PREV] });
    mount();
    const h1 = await screen.findByRole("heading", { level: 1 });
    expect(h1).toHaveTextContent("Security Reviewer");
    expect(h1).toHaveTextContent("openai / gpt-4.1");
    expect(screen.getByRole("link", { name: "All agents" })).toHaveAttribute("href", "/eval");
  });

  it("AC-73: three tiles show the latest usable run, each with its signed change and what it means in words", async () => {
    server({ runs: [LATEST, PREV], usable: [LATEST, PREV] });
    mount();
    await screen.findByRole("group", { name: "Recall" });
    expect(tile("Recall")).toHaveTextContent("80%");
    expect(tile("Recall")).toHaveTextContent("+30 pts · up from the previous run");
    expect(tile("Precision")).toHaveTextContent("40%");
    expect(tile("Precision")).toHaveTextContent("−10 pts · down from the previous run");
    expect(tile("Grounding pass rate")).toHaveTextContent("90%");
    expect(tile("Grounding pass rate")).toHaveTextContent("3 invalid citations");
    // A real change of zero is a delta, never a reason and never missing.
    expect(tile("Grounding pass rate")).toHaveTextContent("0 pts · unchanged from the previous run");
    expect(screen.queryByRole("group", { name: "Passed" })).toBeNull();
  });

  it("AC-73: the change is taken from usable[1], not from a newer run that is not usable", async () => {
    const failed = run("r-failed", "2026-12-17T14:00:00.000Z", { status: "failed", metrics: null });
    server({ runs: [failed, LATEST, PREV], usable: [LATEST, PREV], newer: { id: "r-failed", status: "failed" } });
    mount();
    await screen.findByRole("group", { name: "Recall" });
    expect(tile("Recall")).toHaveTextContent("+30 pts");
    const note = screen.getByRole("note");
    expect(note).toHaveTextContent("The newest full run failed.");
    expect(within(note).getByRole("link", { name: "Open that run" })).toHaveAttribute("href", "/eval/runs/r-failed");
  });

  it("AC-73: with one usable run the tiles say there is no previous run, not 0", async () => {
    server({ runs: [LATEST], usable: [LATEST] });
    mount();
    await screen.findByRole("group", { name: "Recall" });
    expect(tile("Recall")).toHaveTextContent("80%");
    for (const name of ["Recall", "Precision", "Grounding pass rate"]) {
      expect(tile(name)).toHaveTextContent("No change shown: there is no previous finished full run.");
      expect(tile(name)).not.toHaveTextContent("0 pts");
    }
  });

  it("AC-73: runs of different dataset versions show the reason, not a change", async () => {
    const other = { ...PREV, dataset_version: "ffffffff00000000" };
    server({ runs: [LATEST, other], usable: [LATEST, other] });
    mount();
    await screen.findByRole("group", { name: "Recall" });
    expect(tile("Recall")).toHaveTextContent("No change shown: the two runs used different dataset versions.");
    expect(tile("Recall")).not.toHaveTextContent(/pts/);
  });

  it("AC-73: a run with errors shows the reason and names which run has them", async () => {
    const bad = { ...LATEST, status: "completed_with_errors" as const, ...withMetrics({ errors: 1, recall: 0.8 }) };
    server({ runs: [bad, PREV], usable: [bad, PREV] });
    mount();
    await screen.findByRole("group", { name: "Recall" });
    expect(tile("Recall")).toHaveTextContent("No change shown: the latest run has cases that ended in an error.");
    cleanup();
    vi.unstubAllGlobals();
    const badOld = { ...PREV, status: "completed_with_errors" as const, ...withMetrics({ errors: 2 }) };
    server({ runs: [LATEST, badOld], usable: [LATEST, badOld] });
    mount();
    await screen.findByRole("group", { name: "Recall" });
    expect(tile("Precision")).toHaveTextContent("No change shown: the previous run has cases that ended in an error.");
  });

  it("AC-73: a null metric shows n/a and the reason for that tile only", async () => {
    const nulls = { ...LATEST, ...withMetrics({ recall: null, precision: 0.4, grounding: 0.9 }) };
    server({ runs: [nulls, PREV], usable: [nulls, PREV] });
    mount();
    await screen.findByRole("group", { name: "Recall" });
    expect(tile("Recall")).toHaveTextContent("n/a");
    expect(tile("Recall")).toHaveTextContent("No change shown: this metric is n/a in at least one of the two runs.");
    expect(tile("Precision")).toHaveTextContent("−10 pts");
  });

  it("AC-74: without a usable run the tiles name the next step", async () => {
    server({ runs: [], usable: [] });
    mount();
    expect(await screen.findByText("No finished full run yet.")).toBeInTheDocument();
    expect(screen.getByText(/Run all evals once/)).toBeInTheDocument();
    expect(screen.queryByRole("group", { name: "Recall" })).toBeNull();
    expect(screen.getByText("No runs yet.")).toBeInTheDocument();
  });
});

describe("AgentEvals: states", () => {
  it("AC-74: shows a loading state while the agent is on its way", async () => {
    mockApi({ "GET /agents/ag1": () => new Promise(() => {}) });
    mount();
    expect(await screen.findByText("Loading…")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "All agents" })).toBeInTheDocument();
  });

  it("AC-74: an unknown or deleted agent gets our own text and a link to /eval, no Retry and no server text", async () => {
    const http = mockApi({ "GET /agents/gone": () => err(404, "not_found") });
    mount("gone");
    expect(await screen.findByRole("alert")).toHaveTextContent("This agent does not exist or was deleted.");
    expect(screen.queryByText(/SERVER TEXT/)).toBeNull();
    expect(screen.queryByRole("button", { name: "Retry" })).toBeNull();
    expect(screen.getByRole("link", { name: "All agents" })).toHaveAttribute("href", "/eval");
    // No eval data is asked for an agent that is not there.
    await tick();
    expect(http.requests.map((r) => r.path)).toEqual(["/agents/gone"]);
  });

  it("AC-74: a malformed agent id (422) shows the same not-found text and link as an unknown one", async () => {
    mockApi({ "GET /agents/bad": () => err(422, "validation_error") });
    mount("bad");
    expect(await screen.findByRole("alert")).toHaveTextContent("This agent does not exist or was deleted.");
    expect(screen.queryByText(/Check the fields/)).toBeNull();
    expect(screen.getByRole("link", { name: "All agents" })).toHaveAttribute("href", "/eval");
  });

  it("AC-74: a failed read of the agent shows our text with Retry, and Retry reads again", async () => {
    let fail = true;
    const http = server(
      { runs: [LATEST, PREV], usable: [LATEST, PREV] },
      { "GET /agents/ag1": () => (fail ? err(500, "internal") : { body: AGENT }) },
    );
    mount();
    expect(await screen.findByRole("alert")).toHaveTextContent("The agent could not be loaded.");
    expect(screen.queryByText(/SERVER TEXT/)).toBeNull();
    fail = false;
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByRole("heading", { level: 1 })).toHaveTextContent("Security Reviewer");
    expect(http.sent("GET", "/agents/ag1").length).toBe(2);
  });

  it("AC-74: a failed run list shows our text once with Retry, and Retry reads again", async () => {
    let fail = true;
    const http = server(
      { runs: [LATEST, PREV], usable: [LATEST, PREV] },
      {
        "GET /agents/ag1/eval-runs": () =>
          fail ? err(500, "internal") : { body: { runs: [LATEST, PREV], usable: [LATEST, PREV], newer_full: null } },
      },
    );
    mount();
    expect(await screen.findByRole("alert")).toHaveTextContent("The runs could not be loaded.");
    expect(screen.getAllByRole("alert")).toHaveLength(1);
    expect(screen.queryByText(/SERVER TEXT/)).toBeNull();
    fail = false;
    const before = http.sent("GET", "/agents/ag1/eval-runs").length;
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByRole("table", { name: "Eval runs" })).toBeInTheDocument();
    expect(http.sent("GET", "/agents/ag1/eval-runs").length).toBeGreaterThan(before);
  });

  it("AC-74: while the runs load the page shows one loading text for them", async () => {
    server({ runs: [], usable: [] }, { "GET /agents/ag1/eval-runs": () => new Promise(() => {}) });
    mount();
    await screen.findByRole("heading", { level: 1 });
    expect(screen.getAllByText("Loading…")).toHaveLength(1);
  });

  it("AC-74: a long agent name and model are allowed to wrap inside the page", async () => {
    const long = { ...AGENT, name: "A".repeat(120), model: "m".repeat(120) };
    server({ runs: [], usable: [] }, { "GET /agents/ag1": () => ({ body: long }) });
    mount();
    const h1 = await screen.findByRole("heading", { level: 1 });
    expect(h1.firstElementChild).toHaveStyle({ overflowWrap: "anywhere" });
    expect(h1).toHaveTextContent("A".repeat(120));
  });
});

describe("AgentEvals: running run", () => {
  it("AC-53: a page mounted on a running run shows its progress, then refreshes the tiles at the end and stops polling", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const live = run("r-live", "2026-12-17T12:00:00.000Z", { status: "running", metrics: null, done: 1, case_count: 2, finished_at: null });
    const world: World = { runs: [live, PREV], usable: [PREV], newer: { id: "r-live", status: "running" } };
    const http = server(world);
    mount();
    expect(await screen.findByText("1 of 2 cases done")).toBeInTheDocument();
    expect(screen.getByRole("note")).toHaveTextContent("A newer full run is in progress.");
    expect(tile("Recall")).toHaveTextContent("50%");
    expect(screen.getByRole("button", { name: "Run all evals" })).toBeDisabled();
    expect(screen.getByText("A run is in progress.")).toBeInTheDocument();

    const done = run("r-live", "2026-12-17T12:00:00.000Z", withMetrics({ recall: 1, precision: 1, grounding: 1 }));
    world.runs = [done, PREV];
    world.usable = [done, PREV];
    world.newer = null;
    await act(() => vi.advanceTimersByTimeAsync(2100));
    await waitFor(() => expect(screen.queryByText("1 of 2 cases done")).toBeNull());
    await waitFor(() => expect(tile("Recall")).toHaveTextContent("100%"));
    expect(tile("Recall")).toHaveTextContent("+50 pts · up from the previous run");
    expect(screen.queryByRole("note")).toBeNull();
    await waitFor(() => expect(screen.getByRole("button", { name: "Run all evals" })).toBeEnabled());

    const reads = http.sent("GET", "/agents/ag1/eval-runs").length;
    await act(() => vi.advanceTimersByTimeAsync(8000));
    expect(http.sent("GET", "/agents/ag1/eval-runs")).toHaveLength(reads);
  });
});

describe("AgentEvals: history and Compare", () => {
  const A = run("ra", "2026-12-17T10:00:00.000Z");
  const B = run("rb", "2026-12-17T11:00:00.000Z");
  const FAILED = run("rf", "2026-12-17T12:00:00.000Z", { status: "failed", metrics: null });

  it("AC-73: the run table has a checkbox per run and Compare; a failed run cannot be picked", async () => {
    server({ runs: [FAILED, B, A], usable: [B, A] });
    mount();
    const table = await screen.findByRole("table", { name: "Eval runs" });
    const boxes = within(table).getAllByRole("checkbox");
    expect(boxes).toHaveLength(3);
    expect(boxes[0]).toBeDisabled();
    expect(screen.getByRole("button", { name: "Compare" })).toBeDisabled();
  });

  it("AC-56: Compare is on with exactly two usable runs, and old is the earlier start whatever the order of selection", async () => {
    const http = server({ runs: [B, A], usable: [B, A] }, { "GET /eval-runs/compare": () => err(500, "internal") });
    mount();
    const boxes = await screen.findAllByRole("checkbox");
    const compare = screen.getByRole("button", { name: "Compare" });
    fireEvent.click(boxes[0]!); // newer first
    expect(compare).toBeDisabled();
    expect(screen.getByText("Select one more finished run.")).toBeInTheDocument();
    fireEvent.click(boxes[1]!);
    expect(compare).toBeEnabled();
    fireEvent.click(compare);
    await waitFor(() => expect(http.sent("GET", "/eval-runs/compare").length).toBeGreaterThan(0));
    const url = (fetch as unknown as { mock: { calls: [string][] } }).mock.calls.map((c) => c[0]).find((u) => u.includes("/eval-runs/compare"))!;
    expect(new URL(url).searchParams.get("old")).toBe("ra");
    expect(new URL(url).searchParams.get("new")).toBe("rb");
  });

  it("AC-62: the comparison opened from this page says 'Same configuration' for runs of one fingerprint", async () => {
    const config = {
      provider: { old: "o", new: "o", changed: false },
      model: { old: "m", new: "m", changed: false },
      strategy: { old: "s", new: "s", changed: false },
      skills: [],
    };
    const d = { old: 0.5, new: 0.5, delta: 0, reason: null };
    server(
      { runs: [B, A], usable: [B, A] },
      {
        "GET /eval-runs/compare": () => ({
          body: {
            old: A,
            new: B,
            shared_cases: 2,
            shared: { recall: d, precision: d, grounding: d, passed: d, cost_usd: d },
            warnings: [],
            same_configuration: true,
            config,
            prompt_diff: [{ kind: "same", text: "x" }],
            promote: { old: { available: true, reason: null, agent_version: 7, skills_not_restored: [] }, new: { available: false, reason: "already_current", agent_version: 7, skills_not_restored: [] } },
          },
        }),
      },
    );
    mount();
    const boxes = await screen.findAllByRole("checkbox");
    fireEvent.click(boxes[0]!);
    fireEvent.click(boxes[1]!);
    fireEvent.click(screen.getByRole("button", { name: "Compare" }));
    expect(await screen.findByText("Same configuration")).toBeInTheDocument();
  });
});

describe("AgentEvals: Run eval", () => {
  const ready = async () => {
    const button = await screen.findByRole("button", { name: "Run all evals" });
    await waitFor(() => expect(button).toBeEnabled());
    return button;
  };

  it("AC-70: Run eval asks first about the paid run, sends nothing before Start, and Cancel sends nothing", async () => {
    const http = server({ runs: [], usable: [] });
    mount();
    fireEvent.click(await ready());
    const dialog = await screen.findByRole("dialog");
    expect(dialog).toHaveTextContent("1 case will be sent to openai / gpt-4.1.");
    await tick();
    expect(http.sent("POST", "/agents/ag1/eval-runs")).toHaveLength(0);
    fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
    await tick();
    expect(http.sent("POST", "/agents/ag1/eval-runs")).toHaveLength(0);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("AC-70: the button and the dialog it opens have the same name", async () => {
    server({ runs: [], usable: [] });
    mount();
    const button = await ready();
    fireEvent.click(button);
    expect(await screen.findByRole("dialog", { name: button.textContent! })).toBeInTheDocument();
  });

  it("AC-70: without a confirmed case Run eval is off and says why", async () => {
    server({ runs: [], usable: [], cases: [{ ...CASE, state: "draft" }] });
    mount();
    expect(await screen.findByText("Confirm at least one case to run evals.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Run all evals" })).toBeDisabled();
  });

  it("AC-93: after Start the dialog closes and the focus goes to the Runs heading, not to <body>", async () => {
    const world: World = { runs: [], usable: [] };
    server(world);
    mount();
    const opener = await ready();
    opener.focus();
    fireEvent.click(opener);
    await screen.findByRole("dialog");
    await screen.findByText("No runs yet.");
    world.runs = [run("new", "2026-12-17T12:00:00.000Z", { status: "running", metrics: null, done: 0, case_count: 1, finished_at: null })];
    fireEvent.click(screen.getByRole("button", { name: "Start run" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await screen.findByText("0 of 1 cases done");
    await waitFor(() => expect(screen.getByRole("heading", { name: "Runs" })).toHaveFocus());
  });
});

describe("AgentEvals: trend and drop banner", () => {
  it("AC-84: the page charts the usable runs, in time order, under the tiles", async () => {
    server({ runs: [LATEST, PREV], usable: [LATEST, PREV] });
    mount();
    await screen.findByRole("heading", { name: "Metric trend" });
    const stops = screen.getAllByRole("button", { name: /^Run of .*: recall \d+%, precision/ });
    expect(stops).toHaveLength(2);
    // Oldest first: the previous run (recall 50%) comes before the latest (80%).
    expect(stops[0]).toHaveAccessibleName(/recall 50%/);
    expect(stops[1]).toHaveAccessibleName(/recall 80%/);
  });

  it("AC-87: a drop of two points or more shows the banner above the tiles; none shows no banner", async () => {
    server({ runs: [LATEST, PREV], usable: [LATEST, PREV] });
    const first = mount();
    const banner = await screen.findByRole("region", { name: "A metric dropped since the previous run" });
    expect(banner).toHaveTextContent("Precision fell by 10.0 percentage points (50% to 40%)");
    expect(banner).not.toHaveTextContent("Recall fell");
    first.unmount();
    const calm = { ...LATEST, ...withMetrics({ recall: 0.8, precision: 0.5, grounding: 0.9 }) };
    server({ runs: [calm, PREV], usable: [calm, PREV] });
    mount();
    await screen.findByRole("group", { name: "Recall" });
    expect(screen.queryByRole("region", { name: "A metric dropped since the previous run" })).toBeNull();
  });
});

describe("AgentEvals: header, tiles and table of the mockup", () => {
  it("M3: the back link is above the title, the model is a tag and the subtitle comes from the loaded runs", async () => {
    server({ runs: [LATEST, PREV], usable: [LATEST, PREV] });
    mount();
    const h1 = await screen.findByRole("heading", { level: 1 });
    const back = screen.getByRole("link", { name: "All agents" });
    expect(back.compareDocumentPosition(h1) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByTitle("openai / gpt-4.1")).toBeInTheDocument();
    // 2 runs, the dataset of the latest usable run, its case count.
    expect(await screen.findByText(/^Regression harness · 2 runs on ds 3fa9c1d2 · 2 cases$/)).toBeInTheDocument();
  });

  it("M3: one run reads '1 run'; no run says so instead of inventing a dataset", async () => {
    server({ runs: [LATEST], usable: [LATEST] });
    const first = mount();
    expect(await screen.findByText(/Regression harness · 1 run on ds /)).toBeInTheDocument();
    first.unmount();
    server({ runs: [], usable: [] });
    mount();
    expect(await screen.findByText("Regression harness · no runs yet")).toBeInTheDocument();
  });

  it("M3: a full list of 50 runs reads '50+ runs', because the real count is unknown", async () => {
    const many = Array.from({ length: 50 }, (_, i) => run(`m${i}`, new Date(Date.UTC(2026, 11, 1, 0, i)).toISOString()));
    server({ runs: many, usable: [LATEST, PREV] });
    mount();
    expect(await screen.findByText(/Regression harness · 50\+ runs on ds /)).toBeInTheDocument();
  });

  it("M3: a tile with a real delta shows an arrow and a sparkline over the usable runs, oldest first", async () => {
    server({ runs: [LATEST, PREV], usable: [LATEST, PREV] });
    mount();
    await screen.findByRole("group", { name: "Recall" });
    expect(within(tile("Recall")).getByTestId("delta-arrow")).toHaveTextContent("↑");
    expect(within(tile("Precision")).getByTestId("delta-arrow")).toHaveTextContent("↓");
    expect(within(tile("Grounding pass rate")).getByTestId("delta-arrow")).toHaveTextContent("→");
    for (const name of ["Recall", "Precision", "Grounding pass rate"]) {
      expect(within(tile(name)).getByTestId("tile-trend")).toBeInTheDocument();
    }
  });

  it("M3: where no honest delta exists (different datasets) the tile keeps the reason and has no arrow", async () => {
    const other = { ...LATEST, dataset_version: "other-dataset" };
    server({ runs: [other, PREV], usable: [other, PREV] });
    mount();
    await screen.findByRole("group", { name: "Recall" });
    expect(tile("Recall")).toHaveTextContent("No change shown: the two runs used different dataset versions.");
    expect(within(tile("Recall")).queryByTestId("delta-arrow")).toBeNull();
  });

  it("M3: with one usable run there is no sparkline and no arrow", async () => {
    server({ runs: [LATEST], usable: [LATEST] });
    mount();
    await screen.findByRole("group", { name: "Recall" });
    expect(screen.queryByTestId("tile-trend")).toBeNull();
    expect(screen.queryByTestId("delta-arrow")).toBeNull();
  });

  it("M3: the run table has metric bars and the count of selected runs appears next to Compare", async () => {
    server({ runs: [LATEST, PREV], usable: [LATEST, PREV] });
    mount();
    const table = await screen.findByRole("table", { name: "Eval runs" });
    expect(within(table).getAllByTestId("metric-bar")).toHaveLength(6);
    // Compact details: the version is the link to the run (one link per row).
    expect(within(table).getAllByRole("link", { name: /^Open run v\d+ · \w+, started / })).toHaveLength(2);
    expect(screen.queryByTestId("selected-count")).toBeNull();
    fireEvent.click(within(table).getAllByRole("checkbox")[0]!);
    expect(screen.getByTestId("selected-count")).toHaveTextContent("1 selected");
    fireEvent.click(within(table).getAllByRole("checkbox")[1]!);
    expect(screen.getByTestId("selected-count")).toHaveTextContent("2 selected");
  });

  it("M4: the trend is a card with its heading and the legend in the header", async () => {
    server({ runs: [LATEST, PREV], usable: [LATEST, PREV] });
    mount();
    const title = await screen.findByRole("heading", { name: "Metric trend" });
    expect(title.parentElement).toBe(screen.getByRole("list", { name: "Lines in the chart" }).parentElement);
  });

  it("AC-87: the banner appears on the page when the latest usable run fell 2+ points below a clean previous run of the same dataset", async () => {
    const prev = run("p", "2026-12-16T10:00:00.000Z", withMetrics({ recall: 0.5, precision: 0.5, grounding: 0.9 }));
    const latest = run("l", "2026-12-17T10:00:00.000Z", withMetrics({ recall: 0.5, precision: 0.48, grounding: 0.9 }));
    server({ runs: [latest, prev], usable: [latest, prev] });
    mount();
    expect(await screen.findByRole("region", { name: "A metric dropped since the previous run" })).toHaveTextContent("Precision fell by 2.0 percentage points (50% to 48%)");
  });

  it("AC-87: with errors in the previous run (the state of the real data) no banner and no delta are shown", async () => {
    const prev = run("p", "2026-12-16T10:00:00.000Z", { status: "completed_with_errors", ...withMetrics({ recall: 0.5, errors: 1 }) });
    const latest = run("l", "2026-12-17T10:00:00.000Z", withMetrics({ recall: 0 }));
    server({ runs: [latest, prev], usable: [latest, prev] });
    mount();
    await screen.findByRole("group", { name: "Recall" });
    expect(screen.queryByRole("region", { name: "A metric dropped since the previous run" })).toBeNull();
    expect(tile("Recall")).toHaveTextContent("the previous run has cases that ended in an error");
  });
});
