// Covers:
// - The subtitle names a failed run "failed", not "completed"
// - The subtitle names a cancelled run "cancelled"
// - Without a status the subtitle stays "completed" (backward compatible)
// NOTE: `drawer.failed` and `drawer.cancelled` are not in messages/en/runs.json yet; the expected
// strings are the ones the fix will add. `status` is spread untyped because the prop does not exist yet.
import { describe, it, expect, afterEach, vi } from "vitest";
import { screen, cleanup } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { RunTrace } from "@devdigest/shared";
import { mockApi, renderWithProviders } from "@/test/render";
import messages from "../../../messages/en/runs.json";

const TRACE: RunTrace = {
  config: { agent: "Security", version: "1", provider: "openai", model: "gpt-4.1", pr: 482, source: "local" },
  stats: { duration_ms: 8200, tokens_in: 12000, tokens_out: 1500, cost_usd: 0.06, findings: 0, grounding: "0/0 passed" },
  prompt_assembly: { system: "You are a reviewer.", skills: "", skills_tokens: 0, memory: null, specs: null, user: "Review PR #482" },
  tool_calls: [],
  raw_output: "{}",
  memory_pulled: [],
  specs_read: [],
  log: [],
};

// Only the SSE stream is stubbed (jsdom has no EventSource).
vi.mock("@/lib/hooks/reviews", async () => {
  const actual = await vi.importActual<typeof import("@/lib/hooks/reviews")>("@/lib/hooks/reviews");
  return { ...actual, useRunEvents: () => ({ events: [], running: false }) };
});

import { RunTraceDrawer } from "./RunTraceDrawer";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

async function open(extra: object) {
  mockApi({ "GET /runs/r1/trace": () => ({ body: TRACE }) });
  renderWithProviders(
    <NextIntlClientProvider locale="en" messages={{ runs: messages }}>
      <RunTraceDrawer runId="r1" agentName="Security" prNumber={482} onClose={() => {}} {...extra} />
    </NextIntlClientProvider>,
  );
  await screen.findByText("Configuration");
}

describe("RunTraceDrawer subtitle status", () => {
  it("shows failed for a failed run, not completed", async () => {
    await open({ status: "failed" });
    expect(screen.getByText("PR #482 · failed")).toBeInTheDocument();
    expect(screen.queryByText(/completed/)).toBeNull();
  });

  it("shows cancelled for a cancelled run", async () => {
    await open({ status: "cancelled" });
    expect(screen.getByText("PR #482 · cancelled")).toBeInTheDocument();
  });

  it("keeps completed when no status is passed", async () => {
    await open({});
    expect(screen.getByText("PR #482 · completed")).toBeInTheDocument();
  });
});
