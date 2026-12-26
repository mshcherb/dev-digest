// Covers:
// - Configure run renders inside the app shell
// - The results view renders inside the app shell
// - The landing page renders inside the app shell while loading and when the latest-run request fails
import React from "react";
import { describe, it, expect, afterEach, vi } from "vitest";
import { screen, cleanup, within } from "@testing-library/react";
import { mockApi, renderWithProviders } from "@/test/render";
import { multiRun } from "@/test/multi-agent-fixtures";

// A marker shell: the real one (sidebar, palette) is not under test, only that the page sits in it.
vi.mock("@/components/app-shell", () => ({
  AppShell: ({ children }: { children: React.ReactNode }) => (
    <div role="region" aria-label="App shell">
      {children}
    </div>
  ),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/multi-agent-review",
  useSearchParams: () => new URLSearchParams(""),
}));
vi.mock("@/lib/repo-context", () => ({
  useActiveRepo: () => ({ repoId: "r1", repos: [], activeRepo: null, reposLoaded: true, setRepoId: () => {} }),
}));
vi.mock("@/lib/hooks/reviews", async () => {
  const actual = await vi.importActual<typeof import("@/lib/hooks/reviews")>("@/lib/hooks/reviews");
  return { ...actual, useRunEvents: () => ({ events: [], running: false }) };
});

import { ConfigureRun } from "./_components/ConfigureRun";
import { ResultsView } from "./_components/ResultsView";
import MultiAgentLandingPage from "./page";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const shell = () => screen.queryByRole("region", { name: "App shell" });

describe("multi-agent pages in the app shell", () => {
  it("renders Configure run inside the shell", async () => {
    mockApi({
      "GET /repos/r1/pulls": () => ({ body: [] }),
      "GET /agents": () => ({ body: [] }),
      "GET /run-estimates": () => ({ body: [] }),
    });
    renderWithProviders(<ConfigureRun initialPrId={null} />);
    await screen.findByRole("combobox", { name: "Pull request" });
    expect(shell()).not.toBeNull();
    expect(within(shell()!).getByRole("combobox", { name: "Pull request" })).toBeInTheDocument();
  });

  it("renders the results view inside the shell", async () => {
    mockApi({
      "GET /multi-agent-runs/m1": () => ({ body: multiRun({ columns: [], conflicts: [], groups: [] }) }),
      "GET /pulls/pr1/eval-cases": () => ({ body: { cases: [] } }),
    });
    renderWithProviders(<ResultsView multiRunId="m1" />);
    // Loading state is already inside the shell, and so is the loaded view.
    expect(shell()).not.toBeNull();
    await screen.findByRole("group", { name: "View mode" });
    expect(within(shell()!).getByRole("group", { name: "View mode" })).toBeInTheDocument();
  });

  it("renders the landing loading state and its error state inside the shell", async () => {
    mockApi({ "GET /multi-agent-runs/latest": () => new Promise(() => {}) });
    const first = renderWithProviders(<MultiAgentLandingPage />);
    expect(shell()).not.toBeNull();
    expect(within(shell()!).getByRole("status")).toBeInTheDocument();
    first.unmount();
    vi.unstubAllGlobals();

    mockApi({ "GET /multi-agent-runs/latest": () => ({ status: 500, body: { error: { code: "internal", message: "boom" } } }) });
    renderWithProviders(<MultiAgentLandingPage />);
    await screen.findByRole("alert");
    expect(shell()).not.toBeNull();
    expect(within(shell()!).getByRole("alert")).toBeInTheDocument();
  });
});
