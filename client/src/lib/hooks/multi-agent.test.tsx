/* The multi-agent re-read loop: 2 s while running, previous data kept on a failed re-read, stop when settled. */
import React from "react";
import { describe, it, expect, afterEach, vi } from "vitest";
import { renderHook, waitFor, cleanup } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { MultiAgentRun } from "@devdigest/shared";
import { mockApi } from "@/test/render";
import { MULTI_AGENT_POLL_MS, multiAgentKeys, useMultiAgentRun } from "./multi-agent";
import { useFindingAction } from "./reviews";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function run(status: MultiAgentRun["status"]): MultiAgentRun {
  return {
    id: "m1",
    pr_id: "p1",
    pr_number: 7,
    pr_title: "Add limiter",
    ran_at: "2026-12-24T10:00:00.000Z",
    agent_count: 1,
    status,
    finished_at: status === "running" ? null : "2026-12-24T10:00:05.000Z",
    total_duration_ms: status === "running" ? null : 5000,
    total_cost_usd: null,
    total_tokens_in: 0,
    total_tokens_out: 0,
    columns: [],
    conflicts: [],
    groups: [],
  };
}

function wrapper(client: QueryClient) {
  return ({ children }: { children: React.ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
}

const newClient = () => new QueryClient();

describe("useMultiAgentRun", () => {
  it("NFR-05: re-reads every 2 s while running and stops once the run is done", async () => {
    // GET sequence: running, then done. After done no further request may follow.
    const replies = [run("running"), run("done")];
    let calls = 0;
    const http = mockApi({
      "GET /multi-agent-runs/m1": () => ({ body: replies[Math.min(calls++, replies.length - 1)] }),
    });
    const { result } = renderHook(() => useMultiAgentRun("m1"), { wrapper: wrapper(newClient()) });

    await waitFor(() => expect(result.current.data?.status).toBe("running"));
    expect(MULTI_AGENT_POLL_MS).toBe(2000);
    await waitFor(() => expect(result.current.data?.status).toBe("done"), { timeout: 5000 });
    const settledCalls = http.sent("GET", "/multi-agent-runs/m1").length;
    expect(settledCalls).toBe(2);

    // Wait longer than one interval: a done run is not read again.
    await new Promise((r) => setTimeout(r, MULTI_AGENT_POLL_MS + 300));
    expect(http.sent("GET", "/multi-agent-runs/m1").length).toBe(settledCalls);
  }, 12_000);

  it("AC-66: a failed re-read keeps the shown data and the next re-read still turns the run done", async () => {
    // GET sequence: running, 500, done. The stream is not used at all; the column follows the re-reads.
    let calls = 0;
    mockApi({
      "GET /multi-agent-runs/m1": () => {
        calls += 1;
        if (calls === 2) return { status: 500, body: { error: { code: "internal", message: "boom" } } };
        return { body: run(calls === 1 ? "running" : "done") };
      },
    });
    const { result } = renderHook(() => useMultiAgentRun("m1"), { wrapper: wrapper(newClient()) });

    await waitFor(() => expect(result.current.data?.status).toBe("running"));
    // While the 500 is being retried, the previous run stays on screen.
    await waitFor(() => expect(calls).toBeGreaterThanOrEqual(2), { timeout: 5000 });
    expect(result.current.data?.status).toBe("running");
    await waitFor(() => expect(result.current.data?.status).toBe("done"), { timeout: 8000 });
  }, 15_000);

  it("AC-38: an unknown id (404) is an error at once, without retries", async () => {
    const http = mockApi({
      "GET /multi-agent-runs/zzz": () => ({ status: 404, body: { error: { code: "not_found", message: "no" } } }),
    });
    const { result } = renderHook(() => useMultiAgentRun("zzz"), { wrapper: wrapper(newClient()) });
    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(http.sent("GET", "/multi-agent-runs/zzz")).toHaveLength(1);
  });
});

describe("useFindingAction", () => {
  it("AC-47: accept also refreshes the multi-agent reads", async () => {
    mockApi({ "POST /findings/f1/accept": () => ({ body: { finding: {} } }) });
    const client = newClient();
    client.setQueryData(multiAgentKeys.run("m1"), run("done"));
    const { result } = renderHook(() => useFindingAction(), { wrapper: wrapper(client) });

    result.current.mutate({ findingId: "f1", action: "accept", prId: "p1" });
    await waitFor(() => expect(client.getQueryState(multiAgentKeys.run("m1"))?.isInvalidated).toBe(true));
  });
});
