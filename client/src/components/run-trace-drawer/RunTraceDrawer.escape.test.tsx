// Covers:
// - Pressing Escape in the open RunTraceDrawer calls its onClose
import { describe, it, expect, afterEach, vi } from "vitest";
import { screen, cleanup, fireEvent } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { RunTrace } from "@devdigest/shared";
import { mockApi, renderWithProviders } from "@/test/render";
import messages from "../../../messages/en/runs.json";

const TRACE: RunTrace = {
  config: { agent: "Security", version: "1", provider: "openai", model: "gpt-4.1", pr: 482, source: "local" },
  stats: { duration_ms: 8200, tokens_in: 12000, tokens_out: 1500, cost_usd: 0.06, findings: 2, grounding: "2/2 passed" },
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

describe("RunTraceDrawer keyboard", () => {
  it("calls onClose when Escape is pressed", async () => {
    mockApi({ "GET /runs/r1/trace": () => ({ body: TRACE }) });
    const onClose = vi.fn();
    renderWithProviders(
      <NextIntlClientProvider locale="en" messages={{ runs: messages }}>
        <RunTraceDrawer runId="r1" agentName="Security" prNumber={482} onClose={onClose} />
      </NextIntlClientProvider>,
    );
    await screen.findByText("Configuration");
    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
