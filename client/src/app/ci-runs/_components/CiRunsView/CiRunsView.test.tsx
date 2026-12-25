import React from "react";
import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import { act, cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import type { Agent, CiRun, Repo } from "@devdigest/shared";
import { mockApi, renderWithProviders, type ApiHandler } from "@/test/render";
import { ciRun } from "@/test/ci-run-fixture";

// The shell (sidebar, palette, shortcuts) is not part of this page's behaviour.
vi.mock("@/components/app-shell", () => ({
  AppShell: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

const nav = vi.hoisted(() => {
  const listeners = new Set<() => void>();
  const state = { url: "/ci-runs" };
  const go = vi.fn((url: string) => {
    state.url = url;
    listeners.forEach((l) => l());
  });
  const push = vi.fn();
  return { state, listeners, go, push };
});

vi.mock("next/navigation", async () => {
  const { useSyncExternalStore } = await import("react");
  const useUrl = () =>
    new URL(
      useSyncExternalStore(
        (l) => {
          nav.listeners.add(l);
          return () => void nav.listeners.delete(l);
        },
        () => nav.state.url,
      ),
      "http://test",
    );
  return {
    useRouter: () => ({ replace: nav.go, push: nav.push }),
    usePathname: () => useUrl().pathname,
    useSearchParams: () => useUrl().searchParams,
  };
});

import { CiRunsView } from "./CiRunsView";

beforeEach(() => {
  nav.state.url = "/ci-runs";
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  nav.go.mockClear();
  nav.push.mockClear();
});

const AGENTS = [
  { id: "ag1", name: "Security Reviewer" },
  { id: "ag2", name: "Style Reviewer" },
] as Agent[];
const REPOS = [
  { id: "repo1", full_name: "acme/api" },
  { id: "repo2", full_name: "acme/web" },
] as Repo[];

const EMPTY_REFRESH = { repos_checked: 1, stored: 0, skipped: 0, rejected: 0, rejects: [], errors: [] };

function setup(routes: Record<string, ApiHandler> = {}) {
  const http = mockApi({
    "GET /ci/runs": () => ({ body: { rows: [ciRun()], next_cursor: null } }),
    "GET /agents": () => ({ body: AGENTS }),
    "GET /repos": () => ({ body: REPOS }),
    "POST /ci/refresh": () => ({ body: EMPTY_REFRESH }),
    ...routes,
  });
  const view = renderWithProviders(<CiRunsView />);
  return { ...view, http };
}

const listCalls = (http: ReturnType<typeof setup>["http"]) => http.sent("GET", "/ci/runs");

describe("CiRunsView", () => {
  it("AC-53: shows the title, the subtitle and the rows", async () => {
    setup();
    expect(await screen.findByRole("table")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "CI Runs" })).toBeInTheDocument();
    expect(screen.getByText("Agent reviews executed inside CI · not local runs")).toBeInTheDocument();
  });

  it("AC-58: shows a skeleton while the first load runs", () => {
    setup({ "GET /ci/runs": () => new Promise(() => {}) });
    expect(screen.getByRole("status", { name: "Loading CI runs…" })).toBeInTheDocument();
  });

  it("AC-98: a failed first load shows an error and Retry requests again", async () => {
    let calls = 0;
    const { http } = setup({
      "GET /ci/runs": () => {
        calls += 1;
        return calls === 1
          ? { status: 500, body: { error: { code: "internal_error", message: "x" } } }
          : { body: { rows: [ciRun()], next_cursor: null } };
      },
    });
    expect(await screen.findByText("Could not load the CI runs")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByRole("table")).toBeInTheDocument();
    expect(listCalls(http)).toHaveLength(2);
  });

  it("AC-99: no runs shows the empty state with the way to the agents", async () => {
    setup({ "GET /ci/runs": () => ({ body: { rows: [], next_cursor: null } }) });
    expect(await screen.findByText("No CI runs yet")).toBeInTheDocument();
    expect(screen.getByText("Once you export an agent to CI, every automated review shows up here.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Set up CI for an agent" }));
    expect(nav.push).toHaveBeenCalledWith("/agents");
  });

  it("AC-55: Last 7 days is the default and sends since about seven days back", async () => {
    const { http } = setup();
    await screen.findByRole("table");
    const since = listCalls(http)[0]!.query.since!;
    const days = (Date.now() - Date.parse(since)) / 86_400_000;
    expect(days).toBeGreaterThan(6.99);
    expect(days).toBeLessThan(7.01);
    expect(screen.getAllByRole("combobox")[0]).toHaveValue("7d");
  });

  it("AC-55: time, repository and status filters combine in the request; All time sends no since", async () => {
    const { http } = setup();
    await screen.findByRole("table");
    const [time, , repo, status] = screen.getAllByRole("combobox");
    fireEvent.change(time!, { target: { value: "30d" } });
    fireEvent.change(repo!, { target: { value: "acme/web" } });
    fireEvent.change(status!, { target: { value: "failed" } });
    await waitFor(() => {
      const last = listCalls(http).at(-1)!.query;
      expect(last.repo).toBe("acme/web");
      expect(last.status).toBe("failed");
      expect(last.since).toBeDefined();
    });
    fireEvent.change(time!, { target: { value: "all" } });
    await waitFor(() => {
      const last = listCalls(http).at(-1)!.query;
      expect(last.since).toBeUndefined();
      expect(last.repo).toBe("acme/web");
    });
  });

  it("AC-55: ?agent= preselects the agent and is sent; choosing another writes it back to the URL", async () => {
    nav.state.url = "/ci-runs?agent=ag2";
    const { http } = setup();
    await screen.findByRole("table");
    const agent = screen.getAllByRole("combobox")[1]!;
    expect(agent).toHaveValue("ag2");
    expect(listCalls(http)[0]!.query.agent).toBe("ag2");
    fireEvent.change(agent, { target: { value: "ag1" } });
    expect(nav.go).toHaveBeenCalledWith("/ci-runs?agent=ag1");
    await waitFor(() => expect(listCalls(http).at(-1)!.query.agent).toBe("ag1"));
    fireEvent.change(screen.getAllByRole("combobox")[1]!, { target: { value: "" } });
    expect(nav.go).toHaveBeenLastCalledWith("/ci-runs");
  });

  it("AC-56: Refresh shows Refreshing… until the request ends, then the list is read again", async () => {
    let release: (v: { body: unknown }) => void = () => {};
    const { http } = setup({ "POST /ci/refresh": () => new Promise((r) => (release = r)) });
    await screen.findByRole("table");
    fireEvent.click(screen.getByRole("button", { name: "Refresh" }));
    expect(await screen.findByRole("button", { name: "Refreshing…" })).toBeInTheDocument();
    await act(async () => release({ body: EMPTY_REFRESH }));
    expect(await screen.findByRole("button", { name: "Refresh" })).toBeInTheDocument();
    await waitFor(() => expect(listCalls(http)).toHaveLength(2));
  });

  it("AC-57: per-repository errors show a notice and keep the rows", async () => {
    setup({
      "POST /ci/refresh": () => ({
        body: { ...EMPTY_REFRESH, errors: [{ repo: "acme/web", message: "forbidden" }] },
      }),
    });
    await screen.findByRole("table");
    fireEvent.click(screen.getByRole("button", { name: "Refresh" }));
    expect(await screen.findByText("acme/web: forbidden")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Job" })).toBeInTheDocument();
  });

  it("AC-57: a failed refresh shows a notice and keeps the rows", async () => {
    setup({ "POST /ci/refresh": () => ({ status: 500, body: { error: { code: "internal_error", message: "x" } } }) });
    await screen.findByRole("table");
    fireEvent.click(screen.getByRole("button", { name: "Refresh" }));
    expect(await screen.findByText("The refresh failed. The list below may be out of date.")).toBeInTheDocument();
    expect(screen.getByRole("table")).toBeInTheDocument();
  });

  it("AC-95: shows auto-refresh on; NFR-05: one refresh per 60 s while mounted and none after unmount", async () => {
    const { http, unmount } = setup();
    await screen.findByRole("table");
    expect(screen.getByText(/auto-refresh on/)).toBeInTheDocument();
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    // the timer is created on mount: re-render under fake timers
    cleanup();
    renderWithProviders(<CiRunsView />);
    await act(async () => {
      vi.advanceTimersByTime(59_000);
    });
    expect(http.sent("POST", "/ci/refresh")).toHaveLength(0);
    await act(async () => {
      vi.advanceTimersByTime(1_000);
    });
    await waitFor(() => expect(http.sent("POST", "/ci/refresh")).toHaveLength(1));
    // the time of the last refresh is shown
    expect(await screen.findByText(/last refresh/)).toBeInTheDocument();
    await act(async () => {
      vi.advanceTimersByTime(60_000);
    });
    await waitFor(() => expect(http.sent("POST", "/ci/refresh")).toHaveLength(2));
    cleanup();
    await act(async () => {
      vi.advanceTimersByTime(180_000);
    });
    expect(http.sent("POST", "/ci/refresh")).toHaveLength(2);
    unmount();
  });

  it("AC-80: 120 matching rows load 50, then 50, then 20 and the button then disappears (AC-107)", async () => {
    const all = Array.from({ length: 120 }, (_, i) => ciRun({ id: `r${i}`, actions_run_id: i }));
    const { http } = setup({
      "GET /ci/runs": (req) => {
        const start = req.query.cursor ? Number(req.query.cursor) : 0;
        const rows = all.slice(start, start + 50);
        return { body: { rows, next_cursor: start + 50 < all.length ? String(start + 50) : null } };
      },
    });
    await screen.findAllByRole("row");
    expect(screen.getAllByRole("row")).toHaveLength(51);
    fireEvent.click(screen.getByRole("button", { name: "Load more" }));
    await waitFor(() => expect(screen.getAllByRole("row")).toHaveLength(101));
    fireEvent.click(screen.getByRole("button", { name: "Load more" }));
    await waitFor(() => expect(screen.getAllByRole("row")).toHaveLength(121));
    expect(screen.queryByRole("button", { name: "Load more" })).toBeNull();
    // the same filters travel with every page
    expect(listCalls(http).map((r) => r.query.cursor)).toEqual([undefined, "50", "100"]);
    expect(new Set(listCalls(http).map((r) => r.query.since)).size).toBe(1);
  });

  it("AC-107: 30 rows show no Load more", async () => {
    const rows: CiRun[] = Array.from({ length: 30 }, (_, i) => ciRun({ id: `r${i}` }));
    setup({ "GET /ci/runs": () => ({ body: { rows, next_cursor: null } }) });
    await screen.findAllByRole("row");
    expect(screen.getAllByRole("row")).toHaveLength(31);
    expect(screen.queryByRole("button", { name: "Load more" })).toBeNull();
  });

  it("AC-61: Trace opens the details of the run (the shared drawer is not on the branch yet)", async () => {
    setup({
      "GET /ci/runs/r1": () => ({
        body: { ...ciRun(), dependencies: null, digest_status: "unavailable", error: null, findings: [] },
      }),
    });
    fireEvent.click(await screen.findByRole("button", { name: "Trace" }));
    const dialog = await screen.findByRole("dialog");
    expect(await within(dialog).findByText("abcdef0")).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole("button", { name: "Close" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("AC-62: a hostile PR title renders as text", async () => {
    const evil = "<img src=x onerror=alert(1)>";
    setup({ "GET /ci/runs": () => ({ body: { rows: [ciRun({ pr_title: evil })], next_cursor: null } }) });
    expect(await screen.findByText(evil, { exact: false })).toBeInTheDocument();
    expect(document.querySelector("img")).toBeNull();
  });
});
