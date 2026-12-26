import { describe, it, expect, afterEach, vi } from "vitest";
import { screen, cleanup, fireEvent, within, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { RunTrace } from "@devdigest/shared";
import { mockApi, renderWithProviders } from "@/test/render";
import messages from "../../../messages/en/runs.json"; // apps/web/messages/en/runs.json

/** A fresh trace per test; `null` skills is a trace recorded without them. */
function makeTrace(skills: string[] | null = ["secret-gate", "pr-rubric"]): RunTrace {
  return {
    config: {
      agent: "Security",
      version: "1",
      provider: "openai",
      model: "gpt-4.1",
      pr: 482,
      source: "local",
      ...(skills && { skills }),
    },
    stats: { duration_ms: 8200, tokens_in: 12000, tokens_out: 1500, cost_usd: 0.06, findings: 2, grounding: "2/2 passed" },
    prompt_assembly: { system: "You are a reviewer.", skills: "### skill", skills_tokens: 1234, memory: null, specs: null, user: "Review PR #482" },
    tool_calls: [{ tool: "review_file", args: "src/config.ts", meta: "single-pass", ms: 1200 }],
    raw_output: '{"verdict":"request_changes"}',
    memory_pulled: [{ pr: 471, text: "rate-limit public endpoints" }],
    specs_read: [],
    log: [
      { t: "00.10", kind: "info", msg: "Starting review with agent Security" },
      { t: "00.90", kind: "result", msg: "Citation grounding: 2/2 passed" },
    ],
  };
}

// Only the SSE stream is stubbed (jsdom has no EventSource); the trace comes through the real hook.
const live = vi.hoisted(() => ({ running: false }));
vi.mock("@/lib/hooks/reviews", async () => {
  const actual = await vi.importActual<typeof import("@/lib/hooks/reviews")>("@/lib/hooks/reviews");
  return { ...actual, useRunEvents: () => ({ events: [], running: live.running }) };
});

import { useCancelRun } from "@/lib/hooks/reviews";

import { RunTraceDrawer } from "./RunTraceDrawer";

afterEach(() => {
  live.running = false;
  cleanup();
  vi.unstubAllGlobals();
});

/** Render the drawer and wait until the trace has loaded. */
async function renderDrawer(trace: RunTrace = makeTrace()) {
  const http = mockApi({ "GET /runs/r1/trace": () => ({ body: trace }) });
  renderWithProviders(
    <NextIntlClientProvider locale="en" messages={{ runs: messages }}>
      <div data-theme="dark">
        <RunTraceDrawer runId="r1" agentName="Security" prNumber={482} onClose={() => {}} />
      </div>
    </NextIntlClientProvider>,
  );
  await screen.findByText("Configuration");
  return http;
}

describe("A5 Run Trace drawer (smoke)", async () => {
  it("renders the trace tabs and stats", async () => {
    await renderDrawer();
    expect(screen.getByText("Configuration")).toBeInTheDocument();
    expect(screen.getByText("Stats")).toBeInTheDocument();
    expect(screen.getByText("2/2 passed")).toBeInTheDocument();
    expect(screen.getByText("Tool calls")).toBeInTheDocument();
    // M1: COST tile next to DURATION / TOKENS / FINDINGS
    expect(screen.getByText("COST")).toBeInTheDocument();
    expect(screen.getByText("$0.060")).toBeInTheDocument();
    expect(screen.getByText("12K→1.5K")).toBeInTheDocument();
  });

  it("lists the loaded skills, in prompt order", async () => {
    await renderDrawer();
    expect(screen.getByText("Skills loaded")).toBeInTheDocument();
    expect(screen.getAllByText(/^(secret-gate|pr-rubric)$/).map((el) => el.textContent)).toEqual([
      "secret-gate",
      "pr-rubric",
    ]);
  });

  it("omits the skills row for a trace recorded without it", async () => {
    await renderDrawer(makeTrace(null));
    expect(screen.queryByText("Skills loaded")).not.toBeInTheDocument();
  });

  it("opens a searchable dialog from a prompt block and copies the block", async () => {
    const writeText = vi.fn(() => Promise.resolve());
    vi.stubGlobal("navigator", { userAgent: navigator.userAgent, clipboard: { writeText } });
    await renderDrawer();

    const systemRow = screen.getByText("System").closest("div")!;
    fireEvent.click(within(systemRow).getByRole("button", { name: "Copy block" }));
    expect(writeText).toHaveBeenCalledWith("You are a reviewer.");
    // Copying does not open the dialog (the drawer is the only dialog).
    expect(screen.getAllByRole("dialog")).toHaveLength(1);

    fireEvent.click(screen.getByText("Skills (dynamic)"));
    expect(screen.getAllByRole("dialog")).toHaveLength(2);
    const search = screen.getByPlaceholderText("Search in this block…");
    fireEvent.change(search, { target: { value: "skill" } });
    expect(screen.getByText("1 line")).toBeInTheDocument();
    fireEvent.change(search, { target: { value: "zzz" } });
    expect(screen.getByText("No lines match “zzz”")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Clear search" }));
    expect(search).toHaveValue("");

    const blockDialog = search.closest<HTMLElement>('[role="dialog"]')!;
    fireEvent.click(within(blockDialog).getByRole("button", { name: "Close" }));
    expect(screen.getAllByRole("dialog")).toHaveLength(1);
  });

  it("opens the dialog from «expand»", async () => {
    await renderDrawer();
    fireEvent.click(screen.getByRole("button", { name: "Expand System" }));
    expect(screen.getByPlaceholderText("Search in this block…")).toBeInTheDocument();
  });

  it("shows the token count next to the skills block", async () => {
    await renderDrawer();
    expect(screen.getByText("Skills (dynamic)")).toBeInTheDocument();
    expect(screen.getByText("~1,234 tokens")).toBeInTheDocument();
  });

  it("shows the derived intent slot of the prompt and copies it", async () => {
    const writeText = vi.fn(() => Promise.resolve());
    vi.stubGlobal("navigator", { userAgent: navigator.userAgent, clipboard: { writeText } });
    const trace = makeTrace();
    trace.prompt_assembly.intent = "Intent: rate limit the API";
    await renderDrawer(trace);

    const row = screen.getByText("Stated intent — derived (dynamic)").closest("div")!;
    fireEvent.click(within(row).getByRole("button", { name: "Copy block" }));

    expect(writeText).toHaveBeenCalledWith("Intent: rate limit the API");
  });

  it("omits the intent block for a run without an intent", async () => {
    await renderDrawer();
    expect(screen.getByText("System")).toBeInTheDocument();
    expect(screen.queryByText("Stated intent — derived (dynamic)")).not.toBeInTheDocument();
  });

  it("switches to the live log tab", async () => {
    await renderDrawer();
    fireEvent.click(screen.getByText("log"));
    // LiveLogStream renders its filter input
    expect(screen.getByPlaceholderText("Filter log…")).toBeInTheDocument();
  });
});

function Stoppable({ running }: { running: boolean }) {
  const cancel = useCancelRun();
  return <RunTraceDrawer runId="r1" agentName="Security" running={running} onStop={() => cancel.mutate("r1")} onClose={() => {}} />;
}

function renderStoppable(running: boolean, routes: Parameters<typeof mockApi>[0]) {
  const http = mockApi(routes);
  renderWithProviders(
    <NextIntlClientProvider locale="en" messages={{ runs: messages }}>
      <Stoppable running={running} />
    </NextIntlClientProvider>,
  );
  return http;
}

describe("Run trace drawer, multi-agent live behaviour", () => {
  it("AC-52: a 404 before the trace row exists keeps loading, then shows the trace", async () => {
    let calls = 0;
    mockApi({
      "GET /runs/r1/trace": () => (++calls === 1 ? { status: 404, body: { error: { code: "not_found", message: "no trace" } } } : { body: makeTrace() }),
    });
    renderWithProviders(
      <NextIntlClientProvider locale="en" messages={{ runs: messages }}>
        <RunTraceDrawer runId="r1" agentName="Security" onClose={() => {}} />
      </NextIntlClientProvider>,
    );
    // Loading while the first request answered 404 and the retry is pending.
    expect(await screen.findByText("Loading trace…")).toBeInTheDocument();
    expect(await screen.findByText("Configuration", {}, { timeout: 4000 })).toBeInTheDocument();
    expect(calls).toBe(2);
  });

  it("AC-51: a running run opens on the live log with a Stop run button and no trace request", async () => {
    live.running = true;
    const http = renderStoppable(true, { "GET /runs/r1/trace": () => ({ body: makeTrace() }) });
    // The log tab is the open one: its filter input is rendered.
    expect(await screen.findByPlaceholderText("Filter log…")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Stop run" })).toBeInTheDocument();
    expect(http.sent("GET", "/runs/r1/trace")).toHaveLength(0);
  });

  it("AC-53: Stop run sends one cancel for this run only", async () => {
    live.running = true;
    const http = renderStoppable(true, { "POST /runs/r1/cancel": () => ({ body: { ok: true } }) });
    fireEvent.click(await screen.findByRole("button", { name: "Stop run" }));
    await waitFor(() => expect(http.sent("POST", "/runs/r1/cancel")).toHaveLength(1));
    expect(http.requests.filter((r) => r.method === "POST")).toHaveLength(1);
  });

  it("AC-51: after the run the stats and the dropped-by-grounding list are shown, no Stop run", async () => {
    const trace = makeTrace();
    trace.grounding_dropped = [{ file: "src/x.ts", line: 9, title: "Phantom bug", reason: "line not in diff" }];
    await renderDrawer(trace);
    expect(screen.queryByRole("button", { name: "Stop run" })).not.toBeInTheDocument();
    expect(screen.getByText("Dropped by grounding")).toBeInTheDocument();
    expect(screen.getByText("src/x.ts:9")).toBeInTheDocument();
    expect(screen.getByText("Phantom bug")).toBeInTheDocument();
    expect(screen.getByText("line not in diff")).toBeInTheDocument();
  });
});
