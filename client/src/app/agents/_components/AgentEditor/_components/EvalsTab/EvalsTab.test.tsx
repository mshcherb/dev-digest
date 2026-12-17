import React from "react";
import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import { act, cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import type { Agent, AgentEvalCase, AgentEvalCaseRow, AgentEvalRunSummary } from "@devdigest/shared";
import { mockApi, renderWithProviders, type ApiReply } from "@/test/render";
import { runSummary } from "@/test/eval-run-fixture";

/* A tiny router: the URL lives in a store the navigation hooks read, and every `replace` is
   recorded, so a test sees how often and where the tab moved the URL. */
const nav = vi.hoisted(() => {
  const listeners = new Set<() => void>();
  const state = { url: "/agents/ag1?tab=evals", replaced: [] as string[], pushed: [] as string[] };
  const emit = () => listeners.forEach((l) => l());
  return {
    state,
    subscribe: (l: () => void) => {
      listeners.add(l);
      return () => void listeners.delete(l);
    },
    router: {
      replace: (url: string) => {
        state.replaced.push(url);
        state.url = url;
        emit();
      },
      push: (url: string) => {
        state.pushed.push(url);
        state.url = url;
        emit();
      },
    },
  };
});

vi.mock("next/navigation", async () => {
  const { useSyncExternalStore } = await import("react");
  const useUrl = () => new URL(useSyncExternalStore(nav.subscribe, () => nav.state.url), "http://test");
  return { useRouter: () => nav.router, useSearchParams: () => useUrl().searchParams };
});

import { EvalsTab } from "./EvalsTab";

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

const row = (over: Partial<AgentEvalCaseRow> = {}): AgentEvalCaseRow => ({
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
  ...over,
});
const full = (c: AgentEvalCaseRow): AgentEvalCase => ({
  ...c,
  pr: { ...c.pr, body: "PR body" },
  diff: "diff --git a/src/a.ts b/src/a.ts\n--- a/src/a.ts\n+++ b/src/a.ts\n@@ -1,2 +1,3 @@\n a\n+b\n c",
});

const CONFIRMED = row();
const DRAFT = row({ id: "c2", name: "Dismissed one", kind: "must_not_flag", state: "draft" });

const err = (status: number, code: string, details?: unknown): ApiReply => ({
  status,
  body: { error: { code, message: "server text", ...(details ? { details } : {}) } },
});

const run = (id: string, started: string, over: Partial<AgentEvalRunSummary> = {}) =>
  runSummary({ id, started_at: started, ...over });

interface World {
  cases: AgentEvalCaseRow[];
  runs: AgentEvalRunSummary[];
}

function server(world: World, extra: Record<string, () => ApiReply> = {}) {
  const list = () => ({
    body: {
      cases: world.cases,
      confirmed: world.cases.filter((c) => c.state === "confirmed").length,
      passing: 0,
    },
  });
  const http = mockApi({
    "GET /agents/ag1/eval-cases": list,
    "GET /agents/ag1/eval-runs": () => ({ body: { runs: world.runs, usable: [], newer_full: null } }),
    "GET /eval-cases/c1": () => ({ body: full(CONFIRMED) }),
    "GET /eval-cases/c2": () => ({ body: full(DRAFT) }),
    "GET /eval-cases/gone": () => err(404, "not_found"),
    "DELETE /eval-cases/c1": () => {
      world.cases = world.cases.filter((c) => c.id !== "c1");
      return { body: { ok: true } };
    },
    "POST /eval-cases/c2/confirm": () => {
      world.cases = world.cases.map((c) => (c.id === "c2" ? { ...c, state: "confirmed" as const } : c));
      return { body: full(world.cases.find((c) => c.id === "c2")!) };
    },
    "POST /agents/ag1/eval-runs": () => ({ status: 202, body: { run_id: "new" } }),
    ...extra,
  });
  return http;
}

const tick = () => act(() => new Promise<void>((r) => setTimeout(r, 30)));

beforeEach(() => {
  nav.state.url = "/agents/ag1?tab=evals";
  nav.state.replaced = [];
  nav.state.pushed = [];
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

/** Run all evals, once both lists are read (it is off before). */
async function runAllReady() {
  const button = await screen.findByRole("button", { name: "Run all evals" });
  await waitFor(() => expect(button).toBeEnabled());
  return button;
}

const mount = () => renderWithProviders(<EvalsTab agent={AGENT} />);

describe("EvalsTab: cases", () => {
  it("AC-05: a draft case shows the Draft badge, a confirmed one does not", async () => {
    server({ cases: [CONFIRMED, DRAFT], runs: [] });
    mount();
    const draftRow = (await screen.findByText("Dismissed one")).closest("li")!;
    expect(within(draftRow).getByText("Draft")).toBeInTheDocument();
    expect(within(screen.getByText("Null check").closest("li")!).queryByText("Draft")).toBeNull();
    expect(within(draftRow).getByText("Must not flag")).toBeInTheDocument();
  });

  it("AC-20: Confirm on a draft posts to the case, then the row loses its badge", async () => {
    const http = server({ cases: [DRAFT], runs: [] });
    mount();
    fireEvent.click(await screen.findByRole("button", { name: "Confirm case Dismissed one" }));
    await waitFor(() => expect(http.sent("POST", "/eval-cases/c2/confirm")).toHaveLength(1));
    await waitFor(() => expect(screen.queryByText("Draft")).toBeNull());
    expect(screen.queryByRole("button", { name: "Confirm case Dismissed one" })).toBeNull();
  });

  it("AC-20: a failed Confirm is shown in the tab with our text, the draft stays", async () => {
    server({ cases: [DRAFT], runs: [] }, { "POST /eval-cases/c2/confirm": () => err(409, "eval_case_exists") });
    mount();
    fireEvent.click(await screen.findByRole("button", { name: "Confirm case Dismissed one" }));
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Dismissed one");
    expect(alert).toHaveTextContent("An eval case for this finding already exists.");
    expect(alert).not.toHaveTextContent("server text");
    expect(screen.getByText("Draft")).toBeInTheDocument();
  });

  it("AC-04: a confirmed must-find case lists its kind and that it never ran", async () => {
    server({ cases: [CONFIRMED], runs: [] });
    mount();
    const li = (await screen.findByText("Null check")).closest("li")!;
    expect(within(li).getByText("Must find")).toBeInTheDocument();
    expect(within(li).getByText("never run")).toBeInTheDocument();
  });
});

describe("EvalsTab: ?case= deep link", () => {
  it("AC-64: without `case` no dialog opens and no case is read", async () => {
    const http = server({ cases: [CONFIRMED], runs: [] });
    mount();
    await screen.findByText("Null check");
    await tick();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(http.requests.filter((r) => r.path.startsWith("/eval-cases/"))).toHaveLength(0);
  });

  it("AC-64: with `case` the dialog of that case opens", async () => {
    nav.state.url = "/agents/ag1?tab=evals&case=c1";
    const http = server({ cases: [CONFIRMED], runs: [] });
    mount();
    expect(await screen.findByRole("dialog")).toBeInTheDocument();
    expect(await screen.findByText("Eval case · Null check")).toBeInTheDocument();
    expect(http.sent("GET", "/eval-cases/c1").length).toBeGreaterThan(0);
  });

  it("AC-17: Open on a row puts the case id in the URL and opens the dialog, tab kept", async () => {
    server({ cases: [CONFIRMED], runs: [] });
    mount();
    fireEvent.click(await screen.findByRole("button", { name: "Open case Null check" }));
    expect(nav.state.url).toBe("/agents/ag1?tab=evals&case=c1");
    expect(await screen.findByText("Eval case · Null check")).toBeInTheDocument();
  });

  it("AC-64: closing the dialog takes `case` out of the URL once and keeps the other parameters", async () => {
    nav.state.url = "/agents/ag1?tab=evals&x=1&case=c1";
    server({ cases: [CONFIRMED], runs: [] });
    mount();
    await screen.findByText("Eval case · Null check");
    fireEvent.keyDown(document.body, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(nav.state.replaced).toEqual(["/agents/ag1?tab=evals&x=1"]);
  });

  it("AC-64: deleting the case takes `case` out of the URL exactly once", async () => {
    nav.state.url = "/agents/ag1?tab=evals&case=c1";
    const http = server({ cases: [CONFIRMED], runs: [] });
    mount();
    fireEvent.click(await screen.findByRole("button", { name: "Delete" }));
    fireEvent.click(screen.getByRole("button", { name: "Yes, delete" }));
    await waitFor(() => expect(http.sent("DELETE", "/eval-cases/c1")).toHaveLength(1));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await tick();
    expect(nav.state.replaced).toEqual(["/agents/ag1?tab=evals"]);
    // The list was read again without the case.
    await waitFor(() => expect(screen.queryByText("Null check")).toBeNull());
  });

  it("AC-64: an id that no longer exists shows the message with Close, not Retry; Close clears the URL", async () => {
    nav.state.url = "/agents/ag1?tab=evals&case=gone";
    server({ cases: [CONFIRMED], runs: [] });
    mount();
    expect(await screen.findByText("This case no longer exists.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Retry" })).toBeNull();
    fireEvent.click(screen.getAllByRole("button", { name: "Close" }).at(-1)!);
    expect(nav.state.replaced).toEqual(["/agents/ag1?tab=evals"]);
  });
});

describe("EvalsTab: Run all evals", () => {
  it("AC-70: the dialog states the count of confirmed cases and the model; nothing is sent before Start", async () => {
    const http = server({ cases: [CONFIRMED, DRAFT], runs: [] });
    mount();
    fireEvent.click(await runAllReady());
    const dialog = await screen.findByRole("dialog");
    expect(dialog).toHaveTextContent("1 case will be sent to openai / gpt-4.1.");
    await tick();
    expect(http.sent("POST", "/agents/ag1/eval-runs")).toHaveLength(0);
    fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
    await tick();
    expect(http.sent("POST", "/agents/ag1/eval-runs")).toHaveLength(0);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("AC-93: after Confirm in the case list the focus goes to Open of that row, not to <body>", async () => {
    server({ cases: [DRAFT], runs: [] });
    mount();
    const confirm = await screen.findByRole("button", { name: "Confirm case Dismissed one" });
    confirm.focus();
    fireEvent.click(confirm);
    await waitFor(() => expect(screen.queryByRole("button", { name: "Confirm case Dismissed one" })).toBeNull());
    await waitFor(() => expect(screen.getByRole("button", { name: "Open case Dismissed one" })).toHaveFocus());
  });

  it("AC-70: after Start the dialog closes, the user stays on the tab and the runs are read again", async () => {
    const world: World = { cases: [CONFIRMED], runs: [] };
    const http = server(world);
    mount();
    fireEvent.click(await runAllReady());
    await screen.findByRole("dialog");
    await screen.findByText("No runs yet.");
    world.runs = [run("new", "2026-12-17T12:00:00.000Z", { status: "running", metrics: null, done: 0, case_count: 1, finished_at: null })];
    fireEvent.click(screen.getByRole("button", { name: "Start run" }));
    await waitFor(() => expect(http.sent("POST", "/agents/ag1/eval-runs")).toHaveLength(1));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(await screen.findByText("0 of 1 cases done")).toBeInTheDocument();
    expect(nav.state.pushed).toEqual([]);
    expect(nav.state.replaced).toEqual([]);
  });

  it("AC-93: after Start the focus goes to the Runs heading, not to the disabled button or <body>", async () => {
    const world: World = { cases: [CONFIRMED], runs: [] };
    server(world);
    mount();
    const opener = await runAllReady();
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

  it("AC-70: without a confirmed case Run all evals is off and says why", async () => {
    server({ cases: [DRAFT], runs: [] });
    mount();
    const button = await screen.findByRole("button", { name: "Run all evals" });
    await waitFor(() => expect(screen.getByText("Confirm at least one case to run evals.")).toBeInTheDocument());
    expect(button).toBeDisabled();
  });

  it("AC-53: a tab mounted on a running run shows its progress, then Run is available and cases and runs are read again", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const world: World = {
      cases: [CONFIRMED],
      runs: [run("r1", "2026-12-17T12:00:00.000Z", { status: "running", metrics: null, done: 1, case_count: 2, finished_at: null })],
    };
    const http = server(world);
    mount();
    expect(await screen.findByText("1 of 2 cases done")).toBeInTheDocument();
    expect(screen.getByText("A run is in progress.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Run all evals" })).toBeDisabled();

    world.runs = [run("r1", "2026-12-17T12:00:00.000Z")];
    world.cases = [row({ latest: { run_id: "r1", status: "scored", error_reason: null, passed: true, expected: 1, got: 1, edited_since: false, started_at: "2026-12-17T12:00:00.000Z" } })];
    await act(() => vi.advanceTimersByTimeAsync(2100));
    await waitFor(() => expect(screen.queryByText("1 of 2 cases done")).toBeNull());
    await waitFor(() => expect(screen.getByRole("button", { name: "Run all evals" })).toBeEnabled());
    // The cases were read again at the end of the run and show the new result.
    expect(within((await screen.findByText("Null check")).closest("li")!).getByText("Passed · expected 1, got 1")).toBeInTheDocument();
    const casesReads = http.sent("GET", "/agents/ag1/eval-cases").length;
    const runsReads = http.sent("GET", "/agents/ag1/eval-runs").length;
    expect(casesReads).toBeGreaterThanOrEqual(2);
    // Polling stops: nothing more is read.
    await act(() => vi.advanceTimersByTimeAsync(6000));
    expect(http.sent("GET", "/agents/ag1/eval-runs")).toHaveLength(runsReads);
    expect(http.sent("GET", "/agents/ag1/eval-cases")).toHaveLength(casesReads);
  });
});

describe("EvalsTab: case results", () => {
  it("AC-67: a finished case that did not pass reads 'Not passed', as in the run detail, never 'Failed'", async () => {
    // "Failed" is easily read as an errored case; an error says "Error".
    server({
      cases: [row({ latest: { run_id: "r1", status: "scored", error_reason: null, passed: false, expected: 2, got: 1, edited_since: false, started_at: "2026-12-17T12:00:00.000Z" } })],
      runs: [],
    });
    mount();
    const li = (await screen.findByText("Null check")).closest("li")!;
    expect(within(li).getByText("Not passed · expected 2, got 1")).toBeInTheDocument();
    expect(within(li).queryByText(/Failed/)).toBeNull();
  });
});

describe("EvalsTab: history and Compare", () => {
  const A = run("ra", "2026-12-17T10:00:00.000Z");
  const B = run("rb", "2026-12-17T11:00:00.000Z");
  const FAILED = run("rf", "2026-12-17T12:00:00.000Z", { status: "failed", metrics: null });

  it("AC-54: the runs are listed with a link to each run", async () => {
    server({ cases: [CONFIRMED], runs: [B, A] });
    mount();
    const table = await screen.findByRole("table", { name: "Eval runs" });
    expect(within(table).getAllByRole("link")).toHaveLength(2);
    expect(within(table).getAllByRole("link")[0]).toHaveAttribute("href", "/eval/runs/rb");
  });

  it("AC-56: Compare is off with fewer or more than two usable runs, on with two, and a failed run cannot be picked", async () => {
    server({ cases: [CONFIRMED], runs: [FAILED, B, A] });
    mount();
    const compare = await screen.findByRole("button", { name: "Compare" });
    await screen.findAllByRole("checkbox");
    expect(compare).toBeDisabled();
    expect(screen.getByText("Select two finished runs to compare them.")).toBeInTheDocument();
    const boxes = screen.getAllByRole("checkbox");
    expect(boxes[0]).toBeDisabled();
    fireEvent.click(boxes[1]!);
    expect(screen.getByText("Select one more finished run.")).toBeInTheDocument();
    expect(compare).toBeDisabled();
    fireEvent.click(boxes[2]!);
    expect(screen.getByText("Compare the two selected runs.")).toBeInTheDocument();
    expect(compare).toBeEnabled();
  });

  it("AC-56: the selected pair opens a comparison of old and new, whatever the order of selection", async () => {
    const http = server({ cases: [CONFIRMED], runs: [B, A] }, { "GET /eval-runs/compare": () => err(500, "internal") });
    mount();
    const boxes = await screen.findAllByRole("checkbox");
    fireEvent.click(boxes[0]!); // newer first
    fireEvent.click(boxes[1]!);
    fireEvent.click(screen.getByRole("button", { name: "Compare" }));
    await waitFor(() => expect(http.sent("GET", "/eval-runs/compare").length).toBeGreaterThan(0));
    expect(http.requests.find((r) => r.path === "/eval-runs/compare")).toBeDefined();
    const url = (fetch as unknown as { mock: { calls: [string][] } }).mock.calls.map((c) => c[0]).find((u) => u.includes("/eval-runs/compare"))!;
    expect(new URL(url).searchParams.get("old")).toBe("ra");
    expect(new URL(url).searchParams.get("new")).toBe("rb");
  });

  it("AC-56: the selection survives a refetch of the list while a run is polled", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const live = run("rl", "2026-12-17T13:00:00.000Z", { status: "running", metrics: null, done: 0, case_count: 2, finished_at: null });
    const world: World = { cases: [CONFIRMED], runs: [live, B, A] };
    const http = server(world);
    mount();
    await screen.findByText("0 of 2 cases done");
    const boxes = screen.getAllByRole("checkbox");
    fireEvent.click(boxes[1]!);
    fireEvent.click(boxes[2]!);
    expect(screen.getByRole("button", { name: "Compare" })).toBeEnabled();
    const before = http.sent("GET", "/agents/ag1/eval-runs").length;
    world.runs = [{ ...live, done: 1 }, B, A];
    await act(() => vi.advanceTimersByTimeAsync(2100));
    await waitFor(() => expect(screen.getByText("1 of 2 cases done")).toBeInTheDocument());
    expect(http.sent("GET", "/agents/ag1/eval-runs").length).toBeGreaterThan(before);
    expect(screen.getAllByRole("checkbox").filter((b) => (b as HTMLInputElement).checked)).toHaveLength(2);
    expect(screen.getByRole("button", { name: "Compare" })).toBeEnabled();
  });
});

describe("EvalsTab: states", () => {
  it("AC-74: loading, then the empty states name the next step", async () => {
    server({ cases: [], runs: [] });
    mount();
    expect(screen.getByText("Loading cases…")).toBeInTheDocument();
    expect(await screen.findByText("No eval cases yet.")).toBeInTheDocument();
    expect(screen.getByText(/choose "Turn into eval case"/)).toBeInTheDocument();
    expect(await screen.findByText("No runs yet.")).toBeInTheDocument();
    expect(screen.getByText("Confirm at least one eval case, then run all evals.")).toBeInTheDocument();
  });

  it("AC-74: a failed read shows our text with Retry, and Retry reads again", async () => {
    let fail = true;
    const world: World = { cases: [CONFIRMED], runs: [] };
    server(world, {
      "GET /agents/ag1/eval-cases": () =>
        fail ? err(400, "validation_error") : { body: { cases: world.cases, confirmed: 1, passing: 0 } },
    });
    mount();
    const alert = await screen.findByText("The eval cases could not be loaded.");
    expect(alert).toBeInTheDocument();
    expect(screen.queryByText("server text")).toBeNull();
    fail = false;
    fireEvent.click(screen.getAllByRole("button", { name: "Retry" })[0]!);
    expect(await screen.findByText("Null check")).toBeInTheDocument();
  });

  it("AC-74: a failed runs list shows its own error with Retry", async () => {
    server({ cases: [CONFIRMED], runs: [] }, { "GET /agents/ag1/eval-runs": () => err(400, "validation_error") });
    mount();
    expect(await screen.findByText("The runs could not be loaded.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Retry" })).toBeInTheDocument();
  });
});
