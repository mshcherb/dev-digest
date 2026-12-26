import React from "react";
import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import { screen, cleanup, fireEvent, waitFor } from "@testing-library/react";
import type { Agent, AgentRunEstimate, PrMeta } from "@devdigest/shared";
import { mockApi, renderWithProviders, type ApiHandler } from "@/test/render";

const push = vi.fn();
// The shell (sidebar, palette, shortcuts) is not part of this page's behaviour.
vi.mock("@/components/app-shell", () => ({
  AppShell: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push, replace: vi.fn() }),
}));
vi.mock("@/lib/repo-context", () => ({
  useActiveRepo: () => ({ repoId: "r1", repos: [], activeRepo: null, reposLoaded: true, setRepoId: () => {} }),
}));

import { ConfigureRun } from "./ConfigureRun";

function agent(id: string, name: string, enabled = true): Agent {
  return {
    id,
    name,
    description: `${name} agent`,
    provider: "openrouter",
    model: "m",
    system_prompt: "p",
    enabled,
    version: 1,
    strategy: "single-pass",
    ci_fail_on: "critical",
    repo_intel: true,
  } as Agent;
}

function pr(id: string, number: number, status: PrMeta["status"]): PrMeta {
  return { id, number, title: `PR ${number}`, status } as PrMeta;
}

const PULLS = [pr("p1", 1, "open"), pr("p2", 2, "stale"), pr("p3", 3, "merged")];
const AGENTS = [agent("a1", "Security"), agent("a2", "Style"), agent("a3", "Perf", false)];
const ESTIMATES: AgentRunEstimate[] = [
  { agent_id: "a1", est_duration_ms: 12_000, est_cost_usd: 0.03, runs_counted: 4 },
  { agent_id: "a2", est_duration_ms: 8000, est_cost_usd: null, runs_counted: 2 },
];

beforeEach(() => push.mockClear());
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function setup(opts: { agents?: Agent[]; routes?: Record<string, ApiHandler>; prId?: string | null } = {}) {
  const http = mockApi({
    "GET /repos/r1/pulls": () => ({ body: PULLS }),
    "GET /agents": () => ({ body: opts.agents ?? AGENTS }),
    "GET /run-estimates": () => ({ body: ESTIMATES }),
    ...opts.routes,
  });
  renderWithProviders(<ConfigureRun initialPrId={opts.prId ?? null} />);
  return http;
}

const box = (name: RegExp) => screen.getByRole("checkbox", { name });
const prSelect = () => screen.getByRole("combobox", { name: "Pull request" });
const OK_START = {
  "POST /pulls/p1/review": () => ({ body: { pr_id: "p1", runs: [], reviews: [], multi_run_id: "m7" } }),
};

describe("ConfigureRun", () => {
  it("AC-31: stale PRs are not offered; without a PR the message shows and the run is disabled", async () => {
    setup();
    await screen.findByRole("option", { name: "#1 PR 1" });

    expect(screen.queryByRole("option", { name: "#2 PR 2" })).not.toBeInTheDocument();
    expect(screen.getByText("Pick a pull request first")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Run multi-agent review (2)" })).toBeDisabled();

    fireEvent.change(prSelect(), { target: { value: "p1" } });
    expect(screen.queryByText("Pick a pull request first")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Run multi-agent review (2)" })).toBeEnabled();
  });

  it("AC-29: ?pr= preselects a PR of the list", async () => {
    setup({ prId: "p3" });
    await screen.findByRole("option", { name: "#3 PR 3" });
    await waitFor(() => expect((prSelect() as HTMLSelectElement).value).toBe("p3"));
  });

  it("AC-37: a PR that is not in the active repository's list is loaded and shown", async () => {
    const http = setup({
      prId: "px",
      routes: { "GET /pulls/px": () => ({ body: { ...pr("px", 99, "open"), files: [], commits: [], body: "" } }) },
    });
    await screen.findByRole("option", { name: "#99 PR 99" });
    expect(http.sent("GET", "/pulls/px")).toHaveLength(1);
    await waitFor(() => expect((prSelect() as HTMLSelectElement).value).toBe("px"));
  });

  it("AC-32 / AC-64: cards show the estimate, 'cost unknown' or 'no history'", async () => {
    setup();
    expect(await screen.findByText("≈ 12s · $0.030")).toBeInTheDocument();
    // a2 has a duration but no known cost.
    expect(screen.getByText("≈ 8s · cost unknown")).toBeInTheDocument();
    // a3 has no entry at all.
    expect(screen.getByText("no history")).toBeInTheDocument();
  });

  it("AC-33: the total uses the selected agents, with notes for missing history and cost", async () => {
    setup();
    await screen.findByText("≈ 12s · $0.030");
    // Selected by default: Security and Style (parallel → 12 s, cost 0.03, one cost unknown).
    const total = await screen.findByTestId("total-estimate");
    expect(total).toHaveTextContent("Estimated total: ≈ 12s · $0.030");
    expect(total).toHaveTextContent("+1 cost unknown");

    // Adding Perf (no history).
    fireEvent.click(box(/Perf/));
    expect(screen.getByTestId("total-estimate")).toHaveTextContent("+1 without history");
  });

  it("AC-34: labels follow the selection and the start always sends agentIds, then opens the results", async () => {
    const http = setup({ routes: OK_START, prId: "p1" });
    await screen.findByRole("checkbox", { name: /Security/ });
    fireEvent.click(box(/Style/));
    expect(screen.getByRole("button", { name: "Run 1 agent" })).toBeEnabled();
    fireEvent.click(box(/Security/));
    expect(screen.getByRole("button", { name: "Select agents" })).toBeDisabled();
    fireEvent.click(box(/Security/));
    fireEvent.click(box(/Style/));

    fireEvent.click(screen.getByRole("button", { name: "Run multi-agent review (2)" }));
    await waitFor(() => expect(push).toHaveBeenCalledWith("/multi-agent-review/m7"));
    expect(http.sent("POST", "/pulls/p1/review")[0]!.body).toEqual({ agentIds: ["a1", "a2"] });
  });

  it("AC-34: one selected agent is still sent as agentIds", async () => {
    const http = setup({ routes: OK_START, prId: "p1" });
    await screen.findByRole("checkbox", { name: /Security/ });
    fireEvent.click(box(/Style/));
    fireEvent.click(screen.getByRole("button", { name: "Run 1 agent" }));
    await waitFor(() => expect(push).toHaveBeenCalled());
    expect(http.sent("POST", "/pulls/p1/review")[0]!.body).toEqual({ agentIds: ["a1"] });
  });

  it.each([
    [429, "Too many requests"],
    [500, "Internal error"],
  ])("AC-35: a %i answer shows the message and keeps the selection and the page", async (status, message) => {
    setup({
      prId: "p1",
      routes: {
        "POST /pulls/p1/review": () => ({ status, body: { error: { code: "x", message } } }),
      },
    });
    await screen.findByRole("checkbox", { name: /Security/ });
    fireEvent.click(box(/Perf/));
    fireEvent.click(screen.getByRole("button", { name: "Run multi-agent review (3)" }));

    expect(await screen.findByText(`Could not start the review: ${message}`)).toBeInTheDocument();
    expect(push).not.toHaveBeenCalled();
    expect(box(/Perf/)).toHaveAttribute("aria-checked", "true");
    expect(prSelect()).toHaveValue("p1");
    expect(screen.getByRole("button", { name: "Run multi-agent review (3)" })).toBeEnabled();
  });

  it("AC-58: when the estimates fail, cards say 'estimate unavailable' and the run is still allowed", async () => {
    const http = setup({
      prId: "p1",
      routes: {
        "GET /run-estimates": () => ({ status: 500, body: { error: { code: "x", message: "down" } } }),
        ...OK_START,
      },
    });
    const captions = await screen.findAllByText("estimate unavailable", {}, { timeout: 5000 });
    expect(captions).toHaveLength(3);
    const button = screen.getByRole("button", { name: "Run multi-agent review (2)" });
    expect(button).toBeEnabled();
    fireEvent.click(button);
    await waitFor(() => expect(http.sent("POST", "/pulls/p1/review")).toHaveLength(1));
  });

  it("AC-68: Select all and Clear all", async () => {
    setup();
    await screen.findByRole("checkbox", { name: /Security/ });
    fireEvent.click(screen.getByRole("button", { name: "Select all" }));
    for (const n of [/Security/, /Style/, /Perf/]) expect(box(n)).toHaveAttribute("aria-checked", "true");
    fireEvent.click(screen.getByRole("button", { name: "Clear all" }));
    for (const n of [/Security/, /Style/, /Perf/]) expect(box(n)).toHaveAttribute("aria-checked", "false");
  });

  it("AC-57: no agents → 'No agents yet' with a link to /agents", async () => {
    setup({ agents: [] });
    expect(await screen.findByText(/No agents yet/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Create an agent" })).toHaveAttribute("href", "/agents");
  });

  it("AC-61: a merged PR shows the warning and the run is allowed", async () => {
    setup({ prId: "p3" });
    await screen.findByRole("option", { name: "#3 PR 3" });
    expect(await screen.findByText(/Already merged/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Run multi-agent review (2)" })).toBeEnabled();
  });

  it("AC-30: more than 8 selected → disabled with 'At most 8 agents per run'", async () => {
    const nine = Array.from({ length: 9 }, (_, i) => agent(`b${i}`, `Agent${i}`));
    setup({ agents: nine, prId: "p1" });
    await screen.findByRole("checkbox", { name: /Agent0/ });
    expect(screen.getByText("At most 8 agents per run")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Run multi-agent review (9)" })).toBeDisabled();
  });
});
