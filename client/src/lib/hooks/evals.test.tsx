/* The eval hooks against a stubbed fetch and fake timers: polling starts, stops, and starts again
   after a remount; the end of a run refreshes its lists once. */
import React from "react";
import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import { renderHook, cleanup, act } from "@testing-library/react";
import { QueryClientProvider, type QueryClient } from "@tanstack/react-query";
import { createQueryClient } from "@/lib/providers";
import { ToastProvider } from "@/lib/toast";
import {
  EVAL_POLL_INTERVAL_MS,
  evalKeys,
  useAgentEvalCases,
  useAgentEvalRuns,
  useConfirmEvalCase,
  useCreateEvalCase,
  useDeleteEvalCase,
  useEvalCase,
  useEvalCasePreview,
  useEvalComparison,
  useEvalDashboard,
  useEvalRun,
  useEvalRunDetail,
  usePrEvalCases,
  useStartEvalRun,
  useUpdateEvalCase,
} from "./evals";

type Reply = { status?: number; body: unknown };
/** Routes keyed `"METHOD /path?query"`; a function reply is called per request (to change over time). */
type Routes = Record<string, Reply | (() => Reply)>;

function stubFetch(routes: Routes) {
  const calls: { method: string; url: string; body: unknown }[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      const u = new URL(url);
      const method = init?.method ?? "GET";
      calls.push({ method, url: `${u.pathname}${u.search}`, body: typeof init?.body === "string" ? JSON.parse(init.body) : undefined });
      const route = routes[`${method} ${u.pathname}${u.search}`];
      const reply: Reply =
        route === undefined
          ? { status: 404, body: { error: { code: "not_found", message: "none" } } }
          : typeof route === "function"
            ? route()
            : route;
      return new Response(JSON.stringify(reply.body), { status: reply.status ?? 200 });
    }),
  );
  return {
    calls,
    count: (method: string, url: string) => calls.filter((c) => c.method === method && c.url === url).length,
  };
}

const tick = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

function wrapperFor(client: QueryClient) {
  return ({ children }: { children: React.ReactNode }) => (
    <QueryClientProvider client={client}>
      <ToastProvider>{children}</ToastProvider>
    </QueryClientProvider>
  );
}

function run(id: string, status: string, agentId = "a1") {
  return {
    id,
    agent_id: agentId,
    agent_name: "Agent",
    agent_deleted: false,
    agent_version: 1,
    fingerprint: "f".repeat(64),
    scope: "full",
    status,
    fail_reason: null,
    provider: "openai",
    model: "m",
    strategy: "single-pass",
    dataset_version: "d".repeat(64),
    case_count: 2,
    metrics: null,
    done: status === "running" ? 1 : 2,
    tokens_in: 0,
    tokens_out: 0,
    cost_usd: null,
    cost_complete: false,
    duration_ms: null,
    started_at: "2026-12-17T10:00:00Z",
    finished_at: null,
  };
}
const detailOf = (id: string, status: string) => ({ ...run(id, status), snapshot: { system_prompt: "p", skills: [] }, cases: [] });
const progressOf = (id: string, status: string) => ({ ...run(id, status), snapshot: null, cases: [] });

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("AC-53: a run page polls its progress", () => {
  it("AC-53: polls every 2 s while running, reads the full detail once at the end, then stops", async () => {
    let phase = 0;
    const http = stubFetch({
      "GET /eval-runs/r1?view=progress": () => ({ body: progressOf("r1", phase >= 2 ? "completed" : "running") }),
      "GET /eval-runs/r1": { body: detailOf("r1", "completed") },
    });
    const client = createQueryClient();
    const invalidate = vi.spyOn(client, "invalidateQueries");
    const view = renderHook(() => useEvalRun("r1"), { wrapper: wrapperFor(client) });
    await tick(0);
    // first read: progress only, the run is running, no full detail yet
    expect(http.count("GET", "/eval-runs/r1?view=progress")).toBe(1);
    expect(http.count("GET", "/eval-runs/r1")).toBe(0);
    expect(view.result.current.run?.status).toBe("running");
    expect(view.result.current.isFull).toBe(false);

    phase = 1;
    await tick(EVAL_POLL_INTERVAL_MS);
    // one more progress read after one interval, not earlier
    expect(http.count("GET", "/eval-runs/r1?view=progress")).toBe(2);
    expect(http.count("GET", "/eval-runs/r1")).toBe(0);

    phase = 2;
    await tick(EVAL_POLL_INTERVAL_MS);
    await tick(50);
    // the run ended: the full detail is read exactly once
    expect(http.count("GET", "/eval-runs/r1?view=progress")).toBe(3);
    expect(http.count("GET", "/eval-runs/r1")).toBe(1);
    expect(view.result.current.isFull).toBe(true);
    expect(view.result.current.run?.snapshot?.system_prompt).toBe("p");

    // the agent's cases, runs and the dashboard are invalidated once each
    const keys = invalidate.mock.calls.map((c) => JSON.stringify((c[0] as { queryKey: unknown }).queryKey));
    expect(keys.filter((k) => k === JSON.stringify(evalKeys.cases("a1")))).toHaveLength(1);
    expect(keys.filter((k) => k === JSON.stringify(evalKeys.runs("a1")))).toHaveLength(1);
    expect(keys.filter((k) => k === JSON.stringify(evalKeys.dashboard))).toHaveLength(1);

    // nothing more is requested afterwards
    await tick(10 * EVAL_POLL_INTERVAL_MS);
    expect(http.count("GET", "/eval-runs/r1?view=progress")).toBe(3);
    expect(http.count("GET", "/eval-runs/r1")).toBe(1);
  });

  it("AC-53: polling starts again after a remount of a running run", async () => {
    const http = stubFetch({ "GET /eval-runs/r1?view=progress": { body: progressOf("r1", "running") } });
    const client = createQueryClient();
    const first = renderHook(() => useEvalRun("r1"), { wrapper: wrapperFor(client) });
    await tick(0);
    await tick(EVAL_POLL_INTERVAL_MS);
    // two reads before leaving the page
    expect(http.count("GET", "/eval-runs/r1?view=progress")).toBe(2);
    first.unmount();
    await tick(5 * EVAL_POLL_INTERVAL_MS);
    // nothing is read while the page is gone
    expect(http.count("GET", "/eval-runs/r1?view=progress")).toBe(2);

    renderHook(() => useEvalRun("r1"), { wrapper: wrapperFor(client) });
    await tick(0);
    // the remount reads at once and keeps polling
    expect(http.count("GET", "/eval-runs/r1?view=progress")).toBe(3);
    await tick(EVAL_POLL_INTERVAL_MS);
    expect(http.count("GET", "/eval-runs/r1?view=progress")).toBe(4);
  });

  it("AC-53: a run that ended while the page was away refreshes the lists once on remount", async () => {
    let status = "running";
    stubFetch({
      "GET /eval-runs/r1?view=progress": () => ({ body: progressOf("r1", status) }),
      "GET /eval-runs/r1": { body: detailOf("r1", "completed") },
    });
    const client = createQueryClient();
    const invalidate = vi.spyOn(client, "invalidateQueries");
    const first = renderHook(() => useEvalRun("r1"), { wrapper: wrapperFor(client) });
    await tick(0);
    first.unmount();
    status = "completed";
    renderHook(() => useEvalRun("r1"), { wrapper: wrapperFor(client) });
    await tick(0);
    // cached "running" then a fresh "completed": the end is noticed
    const keys = invalidate.mock.calls.map((c) => JSON.stringify((c[0] as { queryKey: unknown }).queryKey));
    expect(keys.filter((k) => k === JSON.stringify(evalKeys.cases("a1")))).toHaveLength(1);
  });

  it("AC-53: a finished run is read as progress, then in full, and never polled", async () => {
    const http = stubFetch({
      "GET /eval-runs/r2?view=progress": { body: progressOf("r2", "completed") },
      "GET /eval-runs/r2": { body: detailOf("r2", "completed") },
    });
    const invalidate = vi.spyOn(createQueryClient(), "invalidateQueries");
    const client = createQueryClient();
    renderHook(() => useEvalRun("r2"), { wrapper: wrapperFor(client) });
    await tick(0);
    await tick(10 * EVAL_POLL_INTERVAL_MS);
    // one progress read and one full read in total
    expect(http.count("GET", "/eval-runs/r2?view=progress")).toBe(1);
    expect(http.count("GET", "/eval-runs/r2")).toBe(1);
    // opening a finished run invalidates nothing
    expect(invalidate).not.toHaveBeenCalled();
  });
});

describe("AC-53: the list hooks poll only while a listed run is running", () => {
  it("AC-53: the agent's run list polls, then stops and invalidates cases and dashboard once", async () => {
    let running = true;
    const http = stubFetch({
      "GET /agents/a1/eval-runs": () => ({
        body: { runs: [run("r1", running ? "running" : "completed")], usable: [], newer_full: null },
      }),
    });
    const client = createQueryClient();
    const invalidate = vi.spyOn(client, "invalidateQueries");
    renderHook(() => useAgentEvalRuns("a1"), { wrapper: wrapperFor(client) });
    await tick(0);
    await tick(EVAL_POLL_INTERVAL_MS);
    // initial read plus one poll while running
    expect(http.count("GET", "/agents/a1/eval-runs")).toBe(2);
    // nothing invalidated while the run goes on
    expect(invalidate).not.toHaveBeenCalled();

    running = false;
    await tick(EVAL_POLL_INTERVAL_MS);
    await tick(50);
    expect(http.count("GET", "/agents/a1/eval-runs")).toBe(3);
    const keys = invalidate.mock.calls.map((c) => JSON.stringify((c[0] as { queryKey: unknown }).queryKey));
    // cases and dashboard once each
    expect(keys.filter((k) => k === JSON.stringify(evalKeys.cases("a1")))).toHaveLength(1);
    expect(keys.filter((k) => k === JSON.stringify(evalKeys.dashboard))).toHaveLength(1);

    await tick(10 * EVAL_POLL_INTERVAL_MS);
    // polling stopped and nothing is invalidated again
    expect(http.count("GET", "/agents/a1/eval-runs")).toBe(3);
    expect(invalidate).toHaveBeenCalledTimes(2);
  });

  it("AC-53: a list without a running run is read once and never polled or invalidated", async () => {
    const http = stubFetch({
      "GET /agents/a1/eval-runs": { body: { runs: [run("r1", "completed")], usable: [], newer_full: null } },
    });
    const client = createQueryClient();
    const invalidate = vi.spyOn(client, "invalidateQueries");
    renderHook(() => useAgentEvalRuns("a1"), { wrapper: wrapperFor(client) });
    await tick(0);
    await tick(10 * EVAL_POLL_INTERVAL_MS);
    expect(http.count("GET", "/agents/a1/eval-runs")).toBe(1);
    expect(invalidate).not.toHaveBeenCalled();
  });

  it("AC-53: the dashboard polls while a run is running and refreshes the agent's lists once at the end", async () => {
    let running = true;
    const http = stubFetch({
      "GET /eval-dashboard": () => ({
        body: { agents: [], runs: [run("r1", running ? "running" : "completed", "a7")] },
      }),
    });
    const client = createQueryClient();
    const invalidate = vi.spyOn(client, "invalidateQueries");
    renderHook(() => useEvalDashboard(), { wrapper: wrapperFor(client) });
    await tick(0);
    await tick(EVAL_POLL_INTERVAL_MS);
    // initial read plus one poll
    expect(http.count("GET", "/eval-dashboard")).toBe(2);

    running = false;
    await tick(EVAL_POLL_INTERVAL_MS);
    await tick(50);
    const keys = invalidate.mock.calls.map((c) => JSON.stringify((c[0] as { queryKey: unknown }).queryKey));
    // the agent that ran: cases and runs, once each
    expect(keys.filter((k) => k === JSON.stringify(evalKeys.cases("a7")))).toHaveLength(1);
    expect(keys.filter((k) => k === JSON.stringify(evalKeys.runs("a7")))).toHaveLength(1);

    await tick(10 * EVAL_POLL_INTERVAL_MS);
    // polling stopped
    expect(http.count("GET", "/eval-dashboard")).toBe(3);
    expect(invalidate).toHaveBeenCalledTimes(2);
  });

  it("AC-53: starting a run refreshes the lists at once, so polling begins", async () => {
    let started = false;
    const http = stubFetch({
      "POST /agents/a1/eval-runs": () => {
        started = true;
        return { status: 202, body: { run_id: "r1" } };
      },
      "GET /agents/a1/eval-runs": () => ({
        body: { runs: started ? [run("r1", "running")] : [], usable: [], newer_full: null },
      }),
      "GET /agents/a1/eval-cases": { body: { cases: [], confirmed: 0, passing: 0 } },
    });
    const client = createQueryClient();
    const view = renderHook(() => ({ list: useAgentEvalRuns("a1"), start: useStartEvalRun("a1") }), {
      wrapper: wrapperFor(client),
    });
    await tick(0);
    expect(http.count("GET", "/agents/a1/eval-runs")).toBe(1);
    await act(async () => {
      view.result.current.start.mutate(undefined);
      await vi.advanceTimersByTimeAsync(0);
    });
    await tick(0);
    // no body for "all cases"; the list was read again right after the start
    expect(http.calls.find((c) => c.method === "POST")?.body).toBeUndefined();
    expect(http.count("GET", "/agents/a1/eval-runs")).toBe(2);
    await tick(EVAL_POLL_INTERVAL_MS);
    // and now it polls
    expect(http.count("GET", "/agents/a1/eval-runs")).toBe(3);
  });
});

describe("routes", () => {
  it("every P1 route has a hook that calls the documented URL", async () => {
    const empty = { cases: [], confirmed: 0, passing: 0 };
    const http = stubFetch({
      "GET /findings/f1/eval-case": { body: { finding_id: "f1" } },
      "POST /findings/f1/eval-case": { status: 201, body: { id: "c1", agent_id: "a1" } },
      "GET /pulls/p1/eval-cases": { body: { cases: [] } },
      "GET /agents/a1/eval-cases": { body: empty },
      "GET /eval-cases/c1": { body: { id: "c1", agent_id: "a1" } },
      "PATCH /eval-cases/c1": { body: { id: "c1", agent_id: "a1" } },
      "DELETE /eval-cases/c1": { body: { ok: true } },
      "POST /eval-cases/c1/confirm": { body: { id: "c1", agent_id: "a1" } },
      "POST /agents/a1/eval-runs": { status: 202, body: { run_id: "r1" } },
      "GET /eval-runs/compare?old=r1&new=r2": { body: { shared_cases: 0 } },
    });
    const client = createQueryClient();
    const view = renderHook(
      () => ({
        preview: useEvalCasePreview("f1"),
        prCases: usePrEvalCases("p1"),
        cases: useAgentEvalCases("a1"),
        one: useEvalCase("c1"),
        compare: useEvalComparison("r1", "r2"),
        create: useCreateEvalCase("f1"),
        update: useUpdateEvalCase("c1"),
        remove: useDeleteEvalCase(),
        confirm: useConfirmEvalCase(),
        start: useStartEvalRun("a1"),
      }),
      { wrapper: wrapperFor(client) },
    );
    await tick(0);
    const expectation = { file: "a.ts", start_line: 1, end_line: 2, severity: null, category: null, title: null };
    await act(async () => {
      view.result.current.create.mutate({ name: "n", expectations: [expectation] });
      view.result.current.update.mutate({ name: "m" });
      view.result.current.remove.mutate("c1");
      view.result.current.confirm.mutate("c1");
      view.result.current.start.mutate("c1");
      await vi.advanceTimersByTimeAsync(0);
    });
    await tick(0);
    const seen = http.calls.map((c) => `${c.method} ${c.url}`);
    for (const expected of [
      "GET /findings/f1/eval-case",
      "POST /findings/f1/eval-case",
      "GET /pulls/p1/eval-cases",
      "GET /agents/a1/eval-cases",
      "GET /eval-cases/c1",
      "PATCH /eval-cases/c1",
      "DELETE /eval-cases/c1",
      "POST /eval-cases/c1/confirm",
      "POST /agents/a1/eval-runs",
      "GET /eval-runs/compare?old=r1&new=r2",
    ]) {
      expect(seen, expected).toContain(expected);
    }
    // a single-case start sends the case id
    expect(http.calls.find((c) => c.method === "POST" && c.url === "/agents/a1/eval-runs")?.body).toEqual({ case_id: "c1" });
    // the finding's case body carries only name and expectations
    expect(http.calls.find((c) => c.method === "POST" && c.url === "/findings/f1/eval-case")?.body).toEqual({
      name: "n",
      expectations: [expectation],
    });
  });

  it("AC-04: a 409 eval_case_exists reaches the caller with the case id in details", async () => {
    stubFetch({
      "POST /findings/f1/eval-case": {
        status: 409,
        body: { error: { code: "eval_case_exists", message: "exists", details: { case_id: "c9" } } },
      },
    });
    const client = createQueryClient();
    const view = renderHook(() => useCreateEvalCase("f1"), { wrapper: wrapperFor(client) });
    await act(async () => {
      view.result.current.mutate({ name: "n", expectations: [] });
      await vi.advanceTimersByTimeAsync(0);
    });
    await tick(0);
    const { existingCaseId } = await import("@/lib/eval-format");
    // the hook keeps the ApiError intact
    expect(existingCaseId(view.result.current.error)).toBe("c9");
  });

  it("a 404 case is not retried", async () => {
    const http = stubFetch({});
    const client = createQueryClient();
    const view = renderHook(() => useEvalCase("gone"), { wrapper: wrapperFor(client) });
    await tick(0);
    await tick(5000);
    // one request, and an error to show "no longer exists"
    expect(http.count("GET", "/eval-cases/gone")).toBe(1);
    expect(view.result.current.isError).toBe(true);
  });
});

describe("ids taken from a URL are encoded into API paths", () => {
  it("S: ?case=../agents/x stays one path segment in every case request", async () => {
    // `/agents/<id>?case=../agents/x` puts the raw text into the hooks: unencoded, `new URL` would
    // resolve `/eval-cases/../agents/x` to `/agents/x`, a different resource.
    const hostile = "../agents/x";
    const encoded = "..%2Fagents%2Fx";
    const http = stubFetch({
      [`GET /eval-cases/${encoded}`]: { status: 404, body: { error: { code: "not_found", message: "none" } } },
      [`PATCH /eval-cases/${encoded}`]: { status: 404, body: { error: { code: "not_found", message: "none" } } },
      [`POST /eval-cases/${encoded}/confirm`]: { status: 404, body: { error: { code: "not_found", message: "none" } } },
      [`DELETE /eval-cases/${encoded}`]: { status: 404, body: { error: { code: "not_found", message: "none" } } },
      [`POST /agents/${encoded}/eval-runs`]: { status: 404, body: { error: { code: "not_found", message: "none" } } },
      [`GET /agents/${encoded}/eval-cases`]: { status: 404, body: { error: { code: "not_found", message: "none" } } },
      [`GET /eval-runs/${encoded}`]: { status: 404, body: { error: { code: "not_found", message: "none" } } },
    });
    const view = renderHook(
      () => ({
        one: useEvalCase(hostile),
        cases: useAgentEvalCases(hostile),
        update: useUpdateEvalCase(hostile),
        remove: useDeleteEvalCase(),
        confirm: useConfirmEvalCase(),
        start: useStartEvalRun(hostile),
        detail: useEvalRunDetail(hostile),
      }),
      { wrapper: wrapperFor(createQueryClient()) },
    );
    await tick(0);
    await act(async () => {
      view.result.current.update.mutate({ name: "m" });
      view.result.current.remove.mutate(hostile);
      view.result.current.confirm.mutate(hostile);
      view.result.current.start.mutate(hostile);
      await vi.advanceTimersByTimeAsync(0);
    });
    await tick(0);
    const seen = http.calls.map((c) => `${c.method} ${c.url}`);
    expect(seen.filter((u) => /^\w+ \/agents\/x(\/|$)/.test(u))).toEqual([]);
    for (const expected of [
      `GET /eval-cases/${encoded}`,
      `PATCH /eval-cases/${encoded}`,
      `POST /eval-cases/${encoded}/confirm`,
      `DELETE /eval-cases/${encoded}`,
      `POST /agents/${encoded}/eval-runs`,
      `GET /agents/${encoded}/eval-cases`,
      `GET /eval-runs/${encoded}`,
    ]) {
      expect(seen).toContain(expected);
    }
  });
});
