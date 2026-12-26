// Covers:
// - The trace drawer opened for a failed column names the run "failed" in its subtitle, not "completed"
// NOTE: `drawer.failed` is not in messages/en/runs.json yet; "failed" is the string the fix will add.
import React from "react";
import { describe, it, expect, afterEach, vi } from "vitest";
import { screen, cleanup } from "@testing-library/react";
import { mockApi, renderWithProviders } from "@/test/render";
import { column, multiRun } from "@/test/multi-agent-fixtures";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/multi-agent-review/m1",
  useSearchParams: () => new URLSearchParams("trace=run1"),
}));
vi.mock("@/components/app-shell", () => ({
  AppShell: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));
// jsdom has no EventSource: only the SSE stream is stubbed.
vi.mock("@/lib/hooks/reviews", async () => {
  const actual = await vi.importActual<typeof import("@/lib/hooks/reviews")>("@/lib/hooks/reviews");
  return { ...actual, useRunEvents: () => ({ events: [], running: false }) };
});

import { ResultsView } from "./ResultsView";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("ResultsView trace drawer status", () => {
  it("labels the drawer of a failed column as failed, not completed", async () => {
    const run = multiRun({
      columns: [
        column("run1", "Security", {
          status: "failed",
          verdict: null,
          score: null,
          error: "OPENROUTER_API_KEY is not configured",
        }),
      ],
      conflicts: [],
      groups: [],
    });
    mockApi({
      "GET /multi-agent-runs/m1": () => ({ body: run }),
      "GET /runs/run1/trace": () => ({ status: 404, body: { error: { code: "not_found", message: "no trace" } } }),
      "GET /pulls/pr1/eval-cases": () => ({ body: { cases: [] } }),
    });
    renderWithProviders(<ResultsView multiRunId="m1" />);
    await screen.findByRole("dialog");
    expect(screen.getByRole("dialog")).not.toHaveTextContent("completed");
    expect(screen.getByRole("dialog")).toHaveTextContent(/· failed/);
  });
});
