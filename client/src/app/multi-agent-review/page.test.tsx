import React from "react";
import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import { screen, cleanup, waitFor } from "@testing-library/react";
import { mockApi, renderWithProviders } from "@/test/render";

const replace = vi.fn();
// The shell (sidebar, palette, shortcuts) is not part of this page's behaviour.
vi.mock("@/components/app-shell", () => ({
  AppShell: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace }) }));

import MultiAgentLandingPage from "./page";

beforeEach(() => replace.mockClear());
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("/multi-agent-review landing", () => {
  it("AC-36: opens the latest run when there is one, else Configure run", async () => {
    mockApi({ "GET /multi-agent-runs/latest": () => ({ body: { id: "m9", pr_id: "pr1", pr_number: 3 } }) });
    const first = renderWithProviders(<MultiAgentLandingPage />);
    // A latest run: replace (not push) to its results page.
    await waitFor(() => expect(replace).toHaveBeenCalledWith("/multi-agent-review/m9"));
    first.unmount();
    replace.mockClear();
    // No run in the workspace: Configure run.
    mockApi({ "GET /multi-agent-runs/latest": () => ({ body: null }) });
    renderWithProviders(<MultiAgentLandingPage />);
    await waitFor(() => expect(replace).toHaveBeenCalledWith("/multi-agent-review/new"));
    expect(screen.queryByRole("alert")).toBeNull();
  });
});
