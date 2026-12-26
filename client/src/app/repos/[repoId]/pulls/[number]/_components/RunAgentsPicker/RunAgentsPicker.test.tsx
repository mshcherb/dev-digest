import React from "react";
import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import { screen, cleanup, fireEvent, waitFor } from "@testing-library/react";
import type { Agent } from "@devdigest/shared";
import { mockApi, renderWithProviders } from "@/test/render";

const push = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push, replace: vi.fn() }),
}));

import { RunAgentsPicker } from "./RunAgentsPicker";

function agent(id: string, name: string, enabled = true): Agent {
  return {
    id,
    name,
    description: "",
    provider: "openrouter",
    model: "m-" + id,
    system_prompt: "p",
    enabled,
    version: 1,
    strategy: "single-pass",
    ci_fail_on: "critical",
    repo_intel: true,
  } as Agent;
}

const THREE = [agent("a1", "Security"), agent("a2", "Style"), agent("a3", "Perf", false)];

beforeEach(() => push.mockClear());
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

async function open(agents: Agent[], extra: Record<string, () => { status?: number; body: unknown }> = {}, props = {}) {
  const http = mockApi({ "GET /agents": () => ({ body: agents }), ...extra });
  const view = renderWithProviders(<RunAgentsPicker prId="p1" {...props} />);
  await waitFor(() => expect(http.sent("GET", "/agents")).toHaveLength(1));
  fireEvent.click(screen.getByRole("button", { name: /Run Review/ }));
  return { http, view };
}

const box = (name: RegExp) => screen.getByRole("checkbox", { name });

describe("RunAgentsPicker", () => {
  it("AC-25: lists every agent, enabled ones preselected, Select all and Clear", async () => {
    await open(THREE);
    await screen.findByRole("checkbox", { name: /Security/ });

    // The disabled agent is listed too, but not selected.
    expect(box(/Security/)).toHaveAttribute("aria-checked", "true");
    expect(box(/Style/)).toHaveAttribute("aria-checked", "true");
    expect(box(/Perf/)).toHaveAttribute("aria-checked", "false");

    fireEvent.click(screen.getByRole("button", { name: "Select all" }));
    expect(box(/Perf/)).toHaveAttribute("aria-checked", "true");

    fireEvent.click(screen.getByRole("button", { name: "Clear" }));
    for (const n of [/Security/, /Style/, /Perf/]) expect(box(n)).toHaveAttribute("aria-checked", "false");
  });

  it("AC-26: the run button reads Select agents (disabled) / Run <name> / Run multi-agent review (N)", async () => {
    await open(THREE);
    await screen.findByRole("checkbox", { name: /Security/ });

    // Three selected.
    fireEvent.click(box(/Perf/));
    expect(screen.getByRole("button", { name: "Run multi-agent review (3)" })).toBeEnabled();

    // One selected.
    fireEvent.click(box(/Style/));
    fireEvent.click(box(/Perf/));
    expect(screen.getByRole("button", { name: "Run Security" })).toBeEnabled();

    // None selected.
    fireEvent.click(box(/Security/));
    expect(screen.getByRole("button", { name: "Select agents" })).toBeDisabled();
  });

  it("AC-30: 9 selected → the run button is disabled and 'At most 8 agents per run' is shown", async () => {
    const nine = Array.from({ length: 9 }, (_, i) => agent(`a${i}`, `Agent${i}`));
    await open(nine);
    await screen.findByRole("checkbox", { name: /Agent0/ });

    expect(screen.getByText("At most 8 agents per run")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Run multi-agent review (9)" })).toBeDisabled();

    // Back to 8: allowed.
    fireEvent.click(box(/Agent8/));
    expect(screen.queryByText("At most 8 agents per run")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Run multi-agent review (8)" })).toBeEnabled();
  });

  it("AC-27: two or more agents send {agentIds} in list order and open the results", async () => {
    const { http } = await open(THREE, {
      "POST /pulls/p1/review": () => ({
        body: { pr_id: "p1", runs: [], reviews: [], multi_run_id: "m9" },
      }),
    });
    await screen.findByRole("checkbox", { name: /Security/ });
    fireEvent.click(screen.getByRole("button", { name: "Run multi-agent review (2)" }));

    await waitFor(() => expect(push).toHaveBeenCalledWith("/multi-agent-review/m9"));
    expect(http.sent("POST", "/pulls/p1/review")[0]!.body).toEqual({ agentIds: ["a1", "a2"] });
  });

  it("AC-28: exactly one agent sends {agentId}, stays on the page and reports the runs", async () => {
    const onRunStart = vi.fn();
    const onRunsStarted = vi.fn();
    const { http } = await open(
      THREE,
      {
        "POST /pulls/p1/review": () => ({
          body: {
            pr_id: "p1",
            runs: [{ run_id: "r1", agent_id: "a1", agent_name: "Security" }],
            reviews: [],
            multi_run_id: null,
          },
        }),
      },
      { onRunStart, onRunsStarted },
    );
    await screen.findByRole("checkbox", { name: /Security/ });
    fireEvent.click(box(/Style/));
    fireEvent.click(screen.getByRole("button", { name: "Run Security" }));

    await waitFor(() => expect(onRunsStarted).toHaveBeenCalledWith(["r1"]));
    expect(onRunStart).toHaveBeenCalledTimes(1);
    expect(http.sent("POST", "/pulls/p1/review")[0]!.body).toEqual({ agentId: "a1" });
    expect(push).not.toHaveBeenCalled();
  });

  it("AC-29: 'Configure agents…' opens Configure run with this PR", async () => {
    await open(THREE);
    fireEvent.click(await screen.findByRole("button", { name: "Configure agents…" }));
    expect(push).toHaveBeenCalledWith("/multi-agent-review/new?pr=p1");
  });

  it("AC-57: with no agents the picker says 'No agents yet' and links to /agents", async () => {
    await open([]);
    expect(await screen.findByText("No agents yet")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Create an agent" })).toHaveAttribute("href", "/agents");
    expect(screen.getByRole("button", { name: "Select agents" })).toBeDisabled();
  });

  it("AC-61: a merged or closed PR shows the warning and the run stays allowed", async () => {
    await open(THREE, {}, { warnMerged: true });
    await screen.findByRole("checkbox", { name: /Security/ });
    expect(screen.getByText(/Already merged/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Run multi-agent review (2)" })).toBeEnabled();
  });

  it("a failed multi-agent start shows the message and keeps the selection", async () => {
    await open(THREE, {
      "POST /pulls/p1/review": () => ({
        status: 429,
        body: { error: { code: "rate_limited", message: "Too many requests" } },
      }),
    });
    await screen.findByRole("checkbox", { name: /Security/ });
    fireEvent.click(screen.getByRole("button", { name: "Run multi-agent review (2)" }));

    expect(await screen.findByText("Too many requests")).toBeInTheDocument();
    expect(box(/Security/)).toHaveAttribute("aria-checked", "true");
    expect(push).not.toHaveBeenCalled();
  });
});
