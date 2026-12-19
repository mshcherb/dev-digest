import React from "react";
import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import { act, cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import type { Agent, AgentEvalCase, AgentEvalCaseRow, AgentEvalRunSummary } from "@devdigest/shared";
import { mockApi, renderWithProviders, type ApiReply } from "@/test/render";
import { METRICS, runSummary } from "@/test/eval-run-fixture";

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
  /** Newest usable runs, newest first (tiles read `usable[0]`). */
  usable?: AgentEvalRunSummary[];
  newer?: { id: string; status: AgentEvalRunSummary["status"] } | null;
  /** The server's X of "Eval cases · X/Y passing". */
  passing?: number;
}

function server(world: World, extra: Record<string, () => ApiReply> = {}) {
  const list = () => ({
    body: {
      cases: world.cases,
      confirmed: world.cases.filter((c) => c.state === "confirmed").length,
      passing: world.passing ?? 0,
    },
  });
  const http = mockApi({
    "GET /agents/ag1/eval-cases": list,
    "GET /agents/ag1/eval-runs": () => ({ body: { runs: world.runs, usable: world.usable ?? [], newer_full: world.newer ?? null } }),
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

  it("AC-20: a failed Confirm is shown inside the row of that case, in the critical colour, not above the list", async () => {
    server({ cases: [CONFIRMED, DRAFT], runs: [] }, { "POST /eval-cases/c2/confirm": () => err(409, "eval_case_exists") });
    mount();
    fireEvent.click(await screen.findByRole("button", { name: "Confirm case Dismissed one" }));
    const alert = await screen.findByRole("alert");
    expect(alert.closest("li")).toBe(screen.getByText("Dismissed one", { selector: "span" }).closest("li"));
    expect(within(screen.getByText("Null check").closest("li")!).queryByRole("alert")).toBeNull();
    expect(alert.style.color).toBe("var(--crit)");
  });

  it("AC-67: the row has one status icon at its left with a text alternative; the result line repeats it in words and has no second icon", async () => {
    const passed = row({ latest: { run_id: "r1", status: "scored", error_reason: null, passed: true, expected: 1, got: 1, edited_since: false, started_at: "2026-12-17T12:00:00.000Z" } });
    server({ cases: [passed, row({ id: "c9", name: "Never ran" })], runs: [] });
    mount();
    const line = (await screen.findByText("Passed · expected 1, got 1")).closest("span")!;
    expect(line.querySelector("svg")).toBeNull();
    expect(line.parentElement!.style.color).toBe("var(--text-secondary)");
    const li = line.closest("li")!;
    const icon = within(li).getByRole("img", { name: "Passed" });
    expect(icon.querySelector("svg")).not.toBeNull();
    expect(icon.dataset.status).toBe("passed");
    expect(icon.style.color).toBe("var(--ok)");
    expect(li.firstElementChild).toBe(icon);
    const never = within(screen.getByText("Never ran").closest("li")!).getByRole("img", { name: "never run" });
    expect(never.dataset.status).toBe("never");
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

  it("AC-17: Edit on a row puts the case id in the URL and opens the dialog, tab kept", async () => {
    server({ cases: [CONFIRMED], runs: [] });
    mount();
    fireEvent.click(await screen.findByRole("button", { name: "Edit case Null check" }));
    expect(nav.state.url).toBe("/agents/ag1?tab=evals&case=c1");
    expect(await screen.findByText("Eval case · Null check")).toBeInTheDocument();
  });

  it("AC-17: Edit on a row opens the dialog straight in edit mode with the first field focused; the draft rules stay", async () => {
    server({ cases: [CONFIRMED, DRAFT], runs: [] });
    mount();
    fireEvent.click(await screen.findByRole("button", { name: "Edit case Null check" }));
    const name = await screen.findByLabelText("Name");
    expect(name).toHaveValue("Null check");
    await waitFor(() => expect(name).toHaveFocus());
    expect(screen.getByRole("button", { name: "Save" })).toBeInTheDocument();
    // Cancel leaves edit mode and a refetch does not reopen it.
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.queryByLabelText("Name")).toBeNull();
    expect(screen.getByRole("button", { name: "Edit" })).toBeInTheDocument();
  });

  it("AC-64: a ?case= link opens the read-only view, not edit mode", async () => {
    nav.state.url = "/agents/ag1?tab=evals&case=c1";
    server({ cases: [CONFIRMED], runs: [] });
    mount();
    await screen.findByText("Eval case · Null check");
    expect(screen.queryByLabelText("Name")).toBeNull();
    expect(screen.getByRole("button", { name: "Edit" })).toBeInTheDocument();
  });

  it("AC-93: Escape on a dialog opened by a link leaves the focus on the cases heading, not <body>", async () => {
    nav.state.url = "/agents/ag1?tab=evals&case=c1";
    server({ cases: [CONFIRMED], runs: [] });
    mount();
    await screen.findByText("Eval case · Null check");
    fireEvent.keyDown(document.body, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await waitFor(() => expect(screen.getByRole("heading", { name: /Eval cases/ })).toHaveFocus());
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

  it("AC-93: after Confirm in the case list the focus goes to Edit of that row, not to <body>", async () => {
    server({ cases: [DRAFT], runs: [] });
    mount();
    const confirm = await screen.findByRole("button", { name: "Confirm case Dismissed one" });
    confirm.focus();
    fireEvent.click(confirm);
    await waitFor(() => expect(screen.queryByRole("button", { name: "Confirm case Dismissed one" })).toBeNull());
    await waitFor(() => expect(screen.getByRole("button", { name: "Edit case Dismissed one" })).toHaveFocus());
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

const PASSED = (over: Partial<NonNullable<AgentEvalCaseRow["latest"]>> = {}) => ({
  run_id: "r1",
  status: "scored" as const,
  error_reason: null,
  passed: true,
  expected: 1,
  got: 1,
  edited_since: false,
  started_at: "2026-12-17T12:00:00.000Z",
  ...over,
});

describe("EvalsTab: tiles", () => {
  const LATEST = run("r-usable", "2026-12-17T10:00:00.000Z", {
    metrics: { ...METRICS, recall: 0.8, precision: 0.5, grounding: 0.75, dropped: 3, passed: 4, total: 5 },
  });
  const tile = (name: string) => screen.getByRole("group", { name });

  it("AC-65: the tiles show recall, precision, grounding pass rate with invalid citations, and passed X/Y of the latest usable run", async () => {
    server({ cases: [CONFIRMED], runs: [LATEST], usable: [LATEST] });
    mount();
    await screen.findByRole("group", { name: "Recall" });
    expect(tile("Recall")).toHaveTextContent("80%");
    expect(tile("Precision")).toHaveTextContent("50%");
    expect(tile("Grounding pass rate")).toHaveTextContent("75%");
    expect(tile("Grounding pass rate")).toHaveTextContent("3 invalid citations");
    // Y is every case of the run, not only the scored ones.
    expect(tile("Passed")).toHaveTextContent("4/5");
    expect(screen.queryByRole("note")).toBeNull();
  });

  it("AC-65: a newer single run and a newer failed run in the list do not change the tiles; a failed newer full run is named in a note", async () => {
    const single = run("r-single", "2026-12-17T13:00:00.000Z", {
      scope: "single",
      metrics: { ...METRICS, recall: 0, precision: 0, grounding: 0, passed: 0, total: 1 },
    });
    const failed = run("r-failed", "2026-12-17T14:00:00.000Z", { status: "failed", metrics: null });
    server({
      cases: [CONFIRMED],
      runs: [failed, single, LATEST],
      usable: [LATEST],
      newer: { id: "r-failed", status: "failed" },
    });
    mount();
    await screen.findByRole("group", { name: "Recall" });
    expect(tile("Recall")).toHaveTextContent("80%");
    expect(tile("Passed")).toHaveTextContent("4/5");
    const note = screen.getByRole("note");
    expect(note).toHaveTextContent("The newest full run failed.");
    expect(within(note).getByRole("link", { name: "Open that run" })).toHaveAttribute("href", "/eval/runs/r-failed");
  });

  it("AC-65: a newer full run that is running is named in a note, and the tiles stay on the last finished run", async () => {
    const live = run("r-live", "2026-12-17T14:00:00.000Z", { status: "running", metrics: null, done: 0, finished_at: null });
    server({ cases: [CONFIRMED], runs: [live, LATEST], usable: [LATEST], newer: { id: "r-live", status: "running" } });
    mount();
    await screen.findByRole("group", { name: "Recall" });
    expect(screen.getByRole("note")).toHaveTextContent("A newer full run is in progress.");
    expect(tile("Recall")).toHaveTextContent("80%");
  });

  it("AC-65: an unknown ratio reads n/a, not 0%", async () => {
    const nulls = run("r-null", "2026-12-17T10:00:00.000Z", {
      metrics: { ...METRICS, recall: null, precision: null, grounding: null, passed: 0, total: 2 },
    });
    server({ cases: [CONFIRMED], runs: [nulls], usable: [nulls] });
    mount();
    await screen.findByRole("group", { name: "Recall" });
    expect(tile("Recall")).toHaveTextContent("n/a");
    expect(tile("Precision")).toHaveTextContent("n/a");
    expect(tile("Grounding pass rate")).toHaveTextContent("n/a");
    expect(tile("Passed")).toHaveTextContent("0/2");
  });

  it("AC-74: without a usable run the tiles say so and name the next step; the link to the full dashboard is there", async () => {
    server({ cases: [CONFIRMED], runs: [], usable: [] });
    mount();
    expect(await screen.findByText("No finished full run yet.")).toBeInTheDocument();
    expect(screen.getByText(/Run all evals once/)).toBeInTheDocument();
    expect(screen.queryByRole("group", { name: "Recall" })).toBeNull();
    expect(screen.getByRole("link", { name: "View full dashboard" })).toHaveAttribute("href", "/eval/ag1");
  });
});

describe("EvalsTab: mockup (tiles with change, row tag, icon actions)", () => {
  const NEW = run("r-new", "2026-12-18T10:00:00.000Z", { metrics: { ...METRICS, recall: 0.9, precision: 0.5, grounding: 0.7, passed: 3, total: 4 } });
  const OLD = run("r-old", "2026-12-17T10:00:00.000Z", { metrics: { ...METRICS, recall: 0.8, precision: 0.6, grounding: 0.7, passed: 2, total: 4 } });
  const tile = (name: string) => screen.getByRole("group", { name });

  it("AC-65: a tile shows the large value in its tone and its change since the previous usable run, with an arrow", async () => {
    server({ cases: [CONFIRMED], runs: [NEW, OLD], usable: [NEW, OLD] });
    mount();
    await screen.findByRole("group", { name: "Recall" });
    // recall 80 -> 90 (up, green value), precision 60 -> 50 (down, amber), grounding unchanged.
    expect(tile("Recall")).toHaveTextContent("90%");
    expect(within(tile("Recall")).getByText("90%").style.color).toBe("var(--ok)");
    expect(tile("Recall")).toHaveTextContent("up from the previous run");
    expect(within(tile("Recall")).getByTestId("delta-arrow")).toHaveTextContent("↑");
    expect(tile("Precision")).toHaveTextContent("down from the previous run");
    expect(within(tile("Precision")).getByTestId("delta-arrow")).toHaveTextContent("↓");
    expect(within(tile("Precision")).getByText("50%").style.color).toBe("var(--crit)");
    expect(tile("Grounding pass rate")).toHaveTextContent("unchanged from the previous run");
    expect(within(tile("Passed")).getByText("3/4").style.color).toBe("var(--warn)");
  });

  it("AC-65: with one usable run the tiles keep the text that no change is shown, and no arrow", async () => {
    server({ cases: [CONFIRMED], runs: [NEW], usable: [NEW] });
    mount();
    await screen.findByRole("group", { name: "Recall" });
    expect(tile("Recall")).toHaveTextContent("No change shown: there is no previous finished full run.");
    expect(within(tile("Recall")).queryByTestId("delta-arrow")).toBeNull();
  });

  it("AC-66: the passing count is a badge next to the heading", async () => {
    server({ cases: [CONFIRMED], runs: [], passing: 1 });
    mount();
    const badge = await screen.findByTestId("passing-badge");
    expect(badge).toHaveTextContent("1 / 1 passing");
    expect(badge.previousElementSibling).toBe(screen.getByRole("heading", { name: "Eval cases" }));
  });

  it("AC-67: a row shows the severity and category of the first expectation as a tag; must_not_flag shows its kind; no tag without them", async () => {
    const exp = (severity: string | null, category: string | null) => ({ file: "a.ts", start_line: 1, end_line: 1, severity, category, title: null });
    server({
      cases: [
        row({ id: "a", name: "Tagged", expectations: [exp("high", "security"), exp("low", "style")] }),
        row({ id: "b", name: "Clean", kind: "must_not_flag", expectations: [exp("high", "security")] }),
        row({ id: "c", name: "Bare" }),
      ],
      runs: [],
    });
    mount();
    const li = async (n: string) => (await screen.findByText(n)).closest("li")!;
    expect(within(await li("Tagged")).getByText("HIGH · security")).toBeInTheDocument();
    expect(within(await li("Tagged")).queryByText("LOW · style")).toBeNull();
    expect(within(await li("Clean")).getByText("Must not flag")).toBeInTheDocument();
    expect(within(await li("Clean")).queryByText(/HIGH/)).toBeNull();
    // The case has neither severity nor category in the list data: no tag is invented.
    expect(within(await li("Bare")).queryByText(/·/)).toBeNull();
  });

  it("AC-69: the name is monospace; Run, Edit and Delete are icon buttons with an aria-label and a tooltip, no visible words", async () => {
    server({ cases: [CONFIRMED], runs: [] });
    mount();
    expect((await screen.findByText("Null check")).style.fontFamily).toContain("mono");
    const li = screen.getByText("Null check").closest("li")!;
    for (const [verb, title] of [["Run", "Run"], ["Edit", "Edit"], ["Delete", "Delete"]] as const) {
      const b = within(li).getByRole("button", { name: `${verb} case Null check` });
      expect(b).toHaveAttribute("title", title);
      expect(b.textContent).toBe("");
      expect(b.querySelector("svg")).not.toBeNull();
    }
  });
});

describe("EvalsTab: heading and row results", () => {
  it("AC-66: the heading counts the passing of the confirmed cases, as the server counts them", async () => {
    // A draft is not in Y; an edited or not-passed case is not in X: the server decides, the tab shows it.
    const cases = [
      row({ id: "a", name: "A", latest: PASSED() }),
      row({ id: "b", name: "B", latest: PASSED({ passed: false, expected: 2, got: 1 }) }),
      row({ id: "c", name: "C", latest: PASSED({ edited_since: true }) }),
      row({ id: "d", name: "D", state: "draft" }),
    ];
    server({ cases, runs: [], passing: 1 });
    mount();
    expect(await screen.findByRole("heading", { name: "Eval cases" })).toBeInTheDocument();
    expect(await screen.findByTestId("passing-badge")).toHaveTextContent("1 / 3 passing");
  });

  it("AC-67: each state of a row reads as text: passed, not passed with the count, error with its reason, never run", async () => {
    const cases = [
      row({ id: "a", name: "Found", kind: "must_find", latest: PASSED({ expected: 2, got: 2 }) }),
      row({ id: "b", name: "Clean", kind: "must_not_flag", latest: PASSED({ passed: false, expected: 0, got: 2 }) }),
      row({ id: "c", name: "Broken", latest: PASSED({ status: "error", error_reason: "timeout", passed: null, expected: null, got: null }) }),
      row({ id: "d", name: "Fresh" }),
    ];
    server({ cases, runs: [] });
    mount();
    const li = async (name: string) => (await screen.findByText(name)).closest("li")!;
    expect(within(await li("Found")).getByText("Passed · expected 2, got 2")).toBeInTheDocument();
    // must_not_flag: expected 0, got = the number of violated expectations.
    expect(within(await li("Clean")).getByText("Not passed · expected 0, got 2")).toBeInTheDocument();
    expect(within(await li("Clean")).getByText("Must not flag")).toBeInTheDocument();
    expect(within(await li("Broken")).getByText("Error · The model did not answer in time.")).toBeInTheDocument();
    expect(within(await li("Fresh")).getByText("never run")).toBeInTheDocument();
  });

  it("AC-68: a case edited after its latest result says so; a renamed one does not", async () => {
    const cases = [
      row({ id: "a", name: "Edited", latest: PASSED({ edited_since: true }) }),
      row({ id: "b", name: "Renamed", latest: PASSED({ edited_since: false }) }),
    ];
    server({ cases, runs: [] });
    mount();
    expect(within((await screen.findByText("Edited")).closest("li")!).getByText("Edited since last result")).toBeInTheDocument();
    expect(within(screen.getByText("Renamed").closest("li")!).queryByText("Edited since last result")).toBeNull();
  });
});

describe("EvalsTab: row actions", () => {
  const LONG = "a-very-long-case-name-".repeat(8);

  it("AC-69: every row has Run, Edit and Delete as buttons named with the case; Run is off for a draft, which has Confirm", async () => {
    server({ cases: [CONFIRMED, DRAFT], runs: [] });
    mount();
    await screen.findByText("Null check");
    for (const name of ["Null check", "Dismissed one"]) {
      for (const verb of ["Run", "Edit", "Delete"]) {
        expect(screen.getByRole("button", { name: `${verb} case ${name}` })).toBeInTheDocument();
      }
    }
    await waitFor(() => expect(screen.getByRole("button", { name: "Run case Null check" })).toBeEnabled());
    expect(screen.getByRole("button", { name: "Run case Dismissed one" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Confirm case Dismissed one" })).toBeEnabled();
    expect(screen.queryByRole("button", { name: "Confirm case Null check" })).toBeNull();
  });

  it("AC-69: while a run is running every Run is off, Edit and Delete stay on; at its end Run is on again with fresh tiles and row results", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const live = run("r1", "2026-12-17T12:00:00.000Z", { status: "running", metrics: null, done: 1, case_count: 2, finished_at: null });
    const world: World = { cases: [CONFIRMED], runs: [live], usable: [], newer: { id: "r1", status: "running" } };
    server(world);
    mount();
    await screen.findByText("1 of 2 cases done");
    expect(screen.getByRole("button", { name: "Run case Null check" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Edit case Null check" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Delete case Null check" })).toBeEnabled();
    expect(screen.queryByRole("group", { name: "Recall" })).toBeNull();

    const done = run("r1", "2026-12-17T12:00:00.000Z", { metrics: { ...METRICS, recall: 0.25, passed: 1, total: 2 } });
    world.runs = [done];
    world.usable = [done];
    world.newer = null;
    world.cases = [row({ latest: PASSED({ expected: 1, got: 1 }) })];
    world.passing = 1;
    await act(() => vi.advanceTimersByTimeAsync(2100));
    await waitFor(() => expect(screen.getByRole("button", { name: "Run case Null check" })).toBeEnabled());
    expect(await screen.findByRole("group", { name: "Recall" })).toHaveTextContent("25%");
    expect(within(screen.getByText("Null check").closest("li")!).getByText("Passed · expected 1, got 1")).toBeInTheDocument();
    expect(screen.getByTestId("passing-badge")).toHaveTextContent("1 / 1 passing");
  });

  it("AC-25: Run on a row asks first about this one case and the model, sends nothing before Start, then starts a single run of it", async () => {
    const world: World = { cases: [CONFIRMED, row({ id: "c3", name: "Other" })], runs: [] };
    const http = server(world, { "POST /agents/ag1/eval-runs": () => ({ status: 202, body: { run_id: "new" } }) });
    mount();
    const opener = await screen.findByRole("button", { name: "Run case Null check" });
    await waitFor(() => expect(opener).toBeEnabled());
    opener.focus();
    fireEvent.click(opener);
    const dialog = await screen.findByRole("dialog", { name: "Run one eval case" });
    expect(dialog).toHaveTextContent('The case "Null check" (1 case) will be sent to openai / gpt-4.1.');
    expect(dialog).toHaveTextContent("costs money");
    await tick();
    expect(http.sent("POST", "/agents/ag1/eval-runs")).toHaveLength(0);
    // Cancel sends nothing and gives the focus back to the row's Run.
    fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(http.sent("POST", "/agents/ag1/eval-runs")).toHaveLength(0);
    expect(opener).toHaveFocus();

    fireEvent.click(opener);
    await screen.findByRole("dialog");
    world.runs = [run("new", "2026-12-17T12:00:00.000Z", { scope: "single", status: "running", metrics: null, done: 0, case_count: 1, finished_at: null })];
    fireEvent.click(screen.getByRole("button", { name: "Start run" }));
    await waitFor(() => expect(http.sent("POST", "/agents/ag1/eval-runs")).toHaveLength(1));
    expect(http.sent("POST", "/agents/ag1/eval-runs")[0]!.body).toEqual({ case_id: "c1" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    // Every Run is off now; the focus must not fall to <body>.
    await screen.findByText("0 of 1 cases done");
    await waitFor(() => expect(screen.getByRole("heading", { name: "Runs" })).toHaveFocus());
  });

  it("AC-25: a refused start of one case shows our text in the dialog, which stays open", async () => {
    server(
      { cases: [CONFIRMED], runs: [] },
      { "POST /agents/ag1/eval-runs": () => err(409, "eval_case_not_confirmed") },
    );
    mount();
    const opener = await screen.findByRole("button", { name: "Run case Null check" });
    await waitFor(() => expect(opener).toBeEnabled());
    fireEvent.click(opener);
    fireEvent.click(await screen.findByRole("button", { name: "Start run" }));
    const alert = await screen.findByRole("alert");
    expect(alert).not.toHaveTextContent("server text");
    expect(alert.textContent!.length).toBeGreaterThan(10);
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("AC-21: Delete on a row asks first, says what is lost, and sends nothing before Yes; No keeps the case and the focus", async () => {
    const http = server({ cases: [CONFIRMED], runs: [] });
    mount();
    const opener = await screen.findByRole("button", { name: "Delete case Null check" });
    opener.focus();
    fireEvent.click(opener);
    const dialog = await screen.findByRole("dialog", { name: "Delete eval case" });
    expect(dialog).toHaveTextContent('Delete the case "Null check"?');
    expect(dialog).toHaveTextContent("expectations and frozen diff are removed");
    expect(dialog).toHaveTextContent("Results of earlier runs keep their own copy");
    await tick();
    expect(http.sent("DELETE", "/eval-cases/c1")).toHaveLength(0);
    fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(http.sent("DELETE", "/eval-cases/c1")).toHaveLength(0);
    expect(screen.getByText("Null check")).toBeInTheDocument();
    expect(opener).toHaveFocus();
  });

  it("AC-21: Yes deletes the case, the row goes, the other rows stay, and the focus lands on the cases heading, not <body>", async () => {
    const http = server({ cases: [CONFIRMED, row({ id: "c3", name: "Other" })], runs: [] }, {
      "GET /eval-cases/c3": () => ({ body: full(row({ id: "c3", name: "Other" })) }),
    });
    mount();
    const opener = await screen.findByRole("button", { name: "Delete case Null check" });
    opener.focus();
    fireEvent.click(opener);
    fireEvent.click(await screen.findByRole("button", { name: "Yes, delete" }));
    await waitFor(() => expect(http.sent("DELETE", "/eval-cases/c1")).toHaveLength(1));
    await waitFor(() => expect(screen.queryByText("Null check")).toBeNull());
    expect(screen.getByText("Other")).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).toBeNull();
    await waitFor(() => expect(screen.getByRole("heading", { name: /^Eval cases/ })).toHaveFocus());
    expect(nav.state.replaced).toEqual([]);
  });

  it("AC-21: a failed delete from a row shows our text inside the dialog, which stays; the case stays", async () => {
    server({ cases: [CONFIRMED], runs: [] }, { "DELETE /eval-cases/c1": () => err(500, "internal_error") });
    mount();
    fireEvent.click(await screen.findByRole("button", { name: "Delete case Null check" }));
    fireEvent.click(await screen.findByRole("button", { name: "Yes, delete" }));
    const alert = await screen.findByRole("alert");
    expect(alert).not.toHaveTextContent("server text");
    expect(within(screen.getByRole("dialog")).getByRole("alert")).toBe(alert);
    expect(screen.getByText("Null check")).toBeInTheDocument();
  });

  it("AC-21: deleting from the case dialog also leaves the focus on the cases heading", async () => {
    nav.state.url = "/agents/ag1?tab=evals&case=c1";
    server({ cases: [CONFIRMED], runs: [] });
    mount();
    fireEvent.click(await screen.findByRole("button", { name: "Delete" }));
    fireEvent.click(screen.getByRole("button", { name: "Yes, delete" }));
    await waitFor(() => expect(screen.queryByText("Null check")).toBeNull());
    await waitFor(() => expect(screen.getByRole("heading", { name: /^Eval cases/ })).toHaveFocus());
  });

  it("AC-69: a row with a long name wraps its text and its actions instead of widening the pane", async () => {
    // jsdom has no layout: this checks the style contract that keeps a 686 px pane free of a scroll bar.
    server({ cases: [row({ name: LONG })], runs: [] });
    mount();
    const li = (await screen.findByText(LONG)).closest("li")!;
    expect(li.style.flexWrap).toBe("wrap");
    expect((screen.getByText(LONG) as HTMLElement).style.overflowWrap).toBe("anywhere");
    expect((screen.getByText(LONG).parentElement as HTMLElement).style.minWidth).toBe("0");
    expect(within(li).getByRole("button", { name: `Delete case ${LONG}` })).toBeInTheDocument();
  });
});

describe("EvalsTab: Case Editor", () => {
  const DIFF = "diff --git a/src/a.ts b/src/a.ts\n--- a/src/a.ts\n+++ b/src/a.ts\n@@ -1,2 +1,3 @@\n a\n+b\n c";
  const MADE = row({ id: "c9", name: "By hand", pr: { number: null, title: "", author: null } });

  it("AC-81: New eval case opens the editor; Create saves the case, opens it in its own dialog with Run case, and the list is read again", async () => {
    const world: World = { cases: [CONFIRMED], runs: [] };
    const http = server(world, {
      "GET /eval-cases/c9": () => ({ body: { ...full(MADE), diff: DIFF, provenance: null } }),
      "POST /agents/ag1/eval-cases": () => {
        world.cases = [...world.cases, MADE];
        return { status: 201, body: { ...full(MADE), diff: DIFF, provenance: null } };
      },
    });
    mount();
    fireEvent.click(await screen.findByRole("button", { name: "New eval case" }));
    const dialog = await screen.findByRole("dialog", { name: "New eval case" });
    expect(within(dialog).getByLabelText("Name")).toHaveFocus();
    fireEvent.change(within(dialog).getByLabelText("Name"), { target: { value: "By hand" } });
    fireEvent.change(within(dialog).getByLabelText("Unified diff"), { target: { value: DIFF } });
    fireEvent.change(within(dialog).getByLabelText("File"), { target: { value: "src/a.ts" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Create case" }));
    await waitFor(() => expect(http.sent("POST", "/agents/ag1/eval-cases")).toHaveLength(1));
    // The editor closes and the saved case opens: the URL carries it, nothing else changes.
    await screen.findByRole("dialog", { name: "Eval case · By hand" });
    expect(screen.queryByRole("dialog", { name: "New eval case" })).toBeNull();
    expect(nav.state.url).toBe("/agents/ag1?tab=evals&case=c9");
    expect(screen.getByRole("button", { name: "Run case" })).toBeInTheDocument();
    expect(await screen.findAllByText("By hand")).not.toHaveLength(0);
    expect(http.sent("GET", "/agents/ag1/eval-cases").length).toBeGreaterThanOrEqual(2);
  });

  it("AC-81: Cancel closes the editor without sending anything and returns the focus to New eval case", async () => {
    const http = server({ cases: [CONFIRMED], runs: [] });
    mount();
    const opener = await screen.findByRole("button", { name: "New eval case" });
    opener.focus();
    fireEvent.click(opener);
    const dialog = await screen.findByRole("dialog", { name: "New eval case" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(opener).toHaveFocus();
    expect(http.sent("POST", "/agents/ag1/eval-cases")).toHaveLength(0);
  });

  it("AC-96: Run case in the dialog asks first, starts a single run of that case, and the dialog stays with the run in progress; the result shows when it ends", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    nav.state.url = "/agents/ag1?tab=evals&case=c1";
    const world: World = { cases: [CONFIRMED], runs: [] };
    const http = server(world);
    mount();
    await screen.findByRole("dialog", { name: "Eval case · Null check" });
    const opener = await screen.findByRole("button", { name: "Run case" });
    await waitFor(() => expect(opener).toBeEnabled());
    opener.focus();
    fireEvent.click(opener);
    const start = await screen.findByRole("dialog", { name: "Run one eval case" });
    expect(start).toHaveTextContent('The case "Null check" (1 case) will be sent to openai / gpt-4.1.');
    expect(start).toHaveTextContent("costs money");
    await tick();
    expect(http.sent("POST", "/agents/ag1/eval-runs")).toHaveLength(0);

    // Escape answers the start question only; the case dialog stays.
    fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Run one eval case" })).toBeNull());
    expect(screen.getByRole("dialog", { name: "Eval case · Null check" })).toBeInTheDocument();
    expect(nav.state.replaced).toEqual([]);

    fireEvent.click(opener);
    await screen.findByRole("dialog", { name: "Run one eval case" });
    world.runs = [run("new", "2026-12-17T12:00:00.000Z", { scope: "single", status: "running", metrics: null, done: 0, case_count: 1, finished_at: null })];
    fireEvent.click(screen.getByRole("button", { name: "Start run" }));
    await waitFor(() => expect(http.sent("POST", "/agents/ag1/eval-runs")).toHaveLength(1));
    expect(http.sent("POST", "/agents/ag1/eval-runs")[0]!.body).toEqual({ case_id: "c1" });
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Run one eval case" })).toBeNull());
    const caseDialog = screen.getByRole("dialog", { name: "Eval case · Null check" });
    expect(await within(caseDialog).findByText("A run is in progress. The result appears here when it ends.")).toBeInTheDocument();
    expect(within(caseDialog).getByRole("button", { name: "Run case" })).toBeDisabled();
    // The focus stays inside the case dialog, not on <body> or the page behind.
    await waitFor(() => expect(caseDialog).toContainElement(document.activeElement as HTMLElement));

    world.runs = [run("new", "2026-12-17T12:00:00.000Z", { scope: "single" })];
    world.cases = [row({ latest: { run_id: "new", status: "scored", error_reason: null, passed: false, expected: 1, got: 0, edited_since: false, started_at: "2026-12-17T12:00:00.000Z" } })];
    await act(() => vi.advanceTimersByTimeAsync(2100));
    expect(await within(caseDialog).findByText("Not passed · expected 1, got 0")).toBeInTheDocument();
    expect(within(caseDialog).queryByText("A run is in progress. The result appears here when it ends.")).toBeNull();
    expect(nav.state.url).toBe("/agents/ag1?tab=evals&case=c1");
  });

  it("AC-96: a refused start of the case from the dialog shows our text in the start dialog, and the case dialog is untouched", async () => {
    nav.state.url = "/agents/ag1?tab=evals&case=c1";
    server({ cases: [CONFIRMED], runs: [] }, { "POST /agents/ag1/eval-runs": () => err(409, "eval_run_in_progress", { run_id: "other" }) });
    mount();
    const opener = await screen.findByRole("button", { name: "Run case" });
    await waitFor(() => expect(opener).toBeEnabled());
    fireEvent.click(opener);
    fireEvent.click(await screen.findByRole("button", { name: "Start run" }));
    expect(await screen.findByText("An eval run of this agent is already running.")).toBeInTheDocument();
    expect(screen.getByRole("dialog", { name: "Eval case · Null check" })).toBeInTheDocument();
  });
});
