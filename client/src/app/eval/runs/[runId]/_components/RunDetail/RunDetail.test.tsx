import { describe, it, expect, afterEach, vi } from "vitest";
import React from "react";
import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { mockApi, renderWithProviders } from "@/test/render";
import { caseResult, METRICS, runDetail } from "@/test/eval-run-fixture";
import { RunDetail } from "./RunDetail";

// The shell (sidebar, palette, shortcuts) is not part of this page's behaviour.
vi.mock("@/components/app-shell", () => ({
  AppShell: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const GET = "GET /eval-runs/run1";
const show = (body: unknown, status = 200) => mockApi({ [GET]: () => ({ status, body }) });
const err = (status: number, code: string) => ({ status, body: { error: { code, message: "SERVER TEXT" } } });

describe("RunDetail", () => {
  it("AC-55: shows metrics, configuration and every case of a finished run", async () => {
    // One page: tiles, the configuration list and a region per case.
    show(runDetail({ cases: [caseResult(), caseResult({ case_id: "c2", name: "Second case" })] }));
    renderWithProviders(<RunDetail runId="run1" />);
    expect(await screen.findByText("Metrics")).toBeInTheDocument();
    expect(screen.getByText("Recall").nextSibling).toHaveTextContent("100%");
    expect(screen.getByText("Precision").nextSibling).toHaveTextContent("50%");
    expect(await screen.findByRole("region", { name: "Case Null check" })).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Case Second case" })).toBeInTheDocument();
  });

  it("AC-28: shows provider, model, strategy, prompt version, dataset with case count, start, duration, tokens and cost", async () => {
    // Each fact of the configuration is in the list next to its label.
    show(runDetail());
    renderWithProviders(<RunDetail runId="run1" />);
    const dl = (await screen.findByText("Configuration")).closest("section")!;
    const cfg = within(dl);
    const valueOf = (label: string) => cfg.getByText(label).nextElementSibling?.textContent;
    expect(valueOf("Provider")).toBe("openai");
    expect(valueOf("Model")).toBe("model-x");
    expect(valueOf("Strategy")).toBe("single-pass");
    expect(valueOf("Agent version")).toBe("v7 · a1b2c3d4");
    expect(valueOf("Dataset")).toBe("ds 3fa9c1d2 · 2 cases");
    expect(valueOf("Duration")).toBe("1.5 s");
    expect(valueOf("Tokens")).toBe("2,400 tok");
    expect(valueOf("Cost")).toBe("$0.012");
  });

  it("AC-43: a null metric reads n/a", async () => {
    // Precision is null when the run has no findings at all.
    show(runDetail({ metrics: { ...METRICS, precision: null } }));
    renderWithProviders(<RunDetail runId="run1" />);
    expect((await screen.findByText("Precision")).nextSibling).toHaveTextContent("n/a");
  });

  it("AC-44: the grounding pass rate comes with the number of invalid citations", async () => {
    // metrics.dropped = invalid citations.
    show(runDetail());
    renderWithProviders(<RunDetail runId="run1" />);
    expect(await screen.findByText("1 invalid citation")).toBeInTheDocument();
    expect(screen.getByText("75%")).toBeInTheDocument();
  });

  it("AC-41: duplicates and unlabelled counts are shown and said to be left out of recall and precision", async () => {
    // Both counts and the note that they do not count.
    show(runDetail());
    renderWithProviders(<RunDetail runId="run1" />);
    expect(await screen.findByText(/1 duplicate finding · 2 unlabelled findings\./)).toBeInTheDocument();
    expect(screen.getByText(/left out of recall and precision/)).toBeInTheDocument();
  });

  it("AC-45: states what is not measured and that precision ignores unlabelled findings", async () => {
    // Both limits are visible on every run page.
    show(runDetail());
    renderWithProviders(<RunDetail runId="run1" />);
    expect(await screen.findByText(/Intent, project documents and repo intel are not measured/)).toBeInTheDocument();
    expect(screen.getByText(/Precision ignores unlabelled findings/)).toBeInTheDocument();
  });

  it("AC-48: 'N of M cases scored' shows only when N is below M", async () => {
    // 2 of 3 scored shows the sentence; 2 of 2 does not.
    show(runDetail({ status: "completed_with_errors", metrics: { ...METRICS, scored: 2, total: 3, errors: 1 }, case_count: 3 }));
    const first = renderWithProviders(<RunDetail runId="run1" />);
    expect(await screen.findByText("2 of 3 cases scored")).toBeInTheDocument();
    first.unmount();
    cleanup();
    show(runDetail());
    renderWithProviders(<RunDetail runId="run1" />);
    await screen.findByText("Metrics");
    expect(screen.queryByText(/cases scored/)).toBeNull();
  });

  it("AC-49: a failed run shows n/a metrics and the reason", async () => {
    // Null ratios, a failure sentence with our reason text.
    show(
      runDetail({
        status: "failed",
        fail_reason: "no_case_scored",
        metrics: { ...METRICS, recall: null, precision: null, grounding: null, scored: 0, errors: 2, passed: 0 },
        cases: [caseResult({ status: "error", error_reason: "provider_error", passed: null, expected: null, got: null, kept: [] })],
      }),
    );
    renderWithProviders(<RunDetail runId="run1" />);
    expect(await screen.findByText("The run failed: no case could be scored")).toBeInTheDocument();
    expect(screen.getByText("Recall").nextSibling).toHaveTextContent("n/a");
    expect(screen.getByText("Grounding pass rate").nextSibling).toHaveTextContent("n/a");
  });

  it("AC-53: a running run shows N of M cases done, and null pr, diff and snapshot do not crash it", async () => {
    // The progress view: metrics null, case pr/diff null, snapshot null.
    show(
      runDetail({
        status: "running",
        metrics: null,
        done: 1,
        case_count: 2,
        duration_ms: null,
        finished_at: null,
        snapshot: null,
        cases: [
          caseResult({ pr: null, diff: null }),
          caseResult({ case_id: "c2", name: "Waiting", pr: null, diff: null, status: "pending", passed: null, expected: null, got: null, kept: [] }),
        ],
      }),
    );
    renderWithProviders(<RunDetail runId="run1" />);
    expect(await screen.findByText("1 of 2 cases done")).toBeInTheDocument();
    expect(screen.getByText("Metrics appear when the run ends.")).toBeInTheDocument();
    expect(screen.getByText("Waiting for the model")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Show diff" })).toBeNull();
  });

  it("AC-71: a deleted agent's run is marked and still opens", async () => {
    // The mark is text next to the agent name.
    show(runDetail({ agent_deleted: true }));
    renderWithProviders(<RunDetail runId="run1" />);
    expect(await screen.findByText("deleted agent")).toBeInTheDocument();
  });

  it("AC-74: loading, then an error with Retry that reads again, then the run", async () => {
    // First answer 500 twice (the hook retries a 5xx once), then success after Retry.
    let fail = true;
    mockApi({ [GET]: () => (fail ? err(500, "internal") : { body: runDetail() }) });
    renderWithProviders(<RunDetail runId="run1" />);
    expect(screen.getByText("Loading the run…")).toBeInTheDocument();
    const alert = await screen.findByRole("alert", {}, { timeout: 4000 });
    expect(alert).toHaveTextContent("Something went wrong");
    expect(screen.queryByText(/SERVER TEXT/)).toBeNull();
    fail = false;
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByText("Metrics")).toBeInTheDocument();
  });

  it("AC-74: a run without cases says so and names the next step", async () => {
    // The empty state of the case list.
    show(runDetail({ cases: [] }));
    renderWithProviders(<RunDetail runId="run1" />);
    expect(await screen.findByText("This run has no case results.")).toBeInTheDocument();
    expect(screen.getByText("Start a new run from the Evals tab of the agent.")).toBeInTheDocument();
  });

  it("AC-74: an unknown run is an error state with our text", async () => {
    // 404 is final: no retry delay, our message, Retry offered.
    show({ error: { code: "not_found", message: "SERVER TEXT" } }, 404);
    renderWithProviders(<RunDetail runId="run1" />);
    expect(await screen.findByRole("alert")).toHaveTextContent("This item no longer exists.");
    expect(screen.getByRole("button", { name: "Retry" })).toBeInTheDocument();
  });

  it("AC-94: headings and status are text", async () => {
    // Status name and the section headings are reachable by role and name.
    show(runDetail());
    renderWithProviders(<RunDetail runId="run1" />);
    await screen.findByText("Metrics");
    expect(screen.getByText("Completed")).toBeInTheDocument();
    for (const name of ["Metrics", "Configuration", "What this measures", "Cases"]) {
      expect(screen.getByRole("heading", { name })).toBeInTheDocument();
    }
  });

  it("NFR-06: an agent name with markup is text", async () => {
    // Untrusted agent name: no element.
    show(runDetail({ agent_name: "<img src=x onerror=alert(1)>" }));
    renderWithProviders(<RunDetail runId="run1" />);
    await screen.findByText("Metrics");
    expect(document.querySelector("img")).toBeNull();
    expect(screen.getByText("<img src=x onerror=alert(1)>")).toBeInTheDocument();
  });

  it("AC-53: the detail is read once the run has ended", async () => {
    // The progress and the full detail are two requests; no polling loop afterwards.
    const api = show(runDetail());
    renderWithProviders(<RunDetail runId="run1" />);
    await screen.findByRole("region", { name: "Case Null check" });
    await waitFor(() => expect(api.sent("GET", "/eval-runs/run1").length).toBe(2));
  });

  it("AC-49: a failed run shows passed as n/a and leaves out the stored invalid-citation, duplicate and unlabelled counts", async () => {
    // The server stores 0 in these counters for a failed run; the screen must not read them as results.
    show(
      runDetail({
        status: "failed",
        fail_reason: "interrupted",
        metrics: { ...METRICS, recall: null, precision: null, grounding: null, scored: 2, total: 6, errors: 4, passed: 0, dropped: 0, duplicates: 0, unlabelled: 0 },
      }),
    );
    renderWithProviders(<RunDetail runId="run1" />);
    await screen.findByText("The run failed: the server stopped during the run");
    const metrics = within(document.getElementById("run-metrics")!.closest("section")!);
    expect(metrics.getByText("Passed").nextSibling).toHaveTextContent("n/a");
    expect(screen.queryByText("0/6")).toBeNull();
    expect(metrics.queryByText(/invalid citation/)).toBeNull();
    expect(metrics.queryByText(/duplicate/)).toBeNull();
    expect(metrics.queryByText(/unlabelled/)).toBeNull();
    // The coverage line stays.
    expect(metrics.getByText(/2 of 6 cases scored/)).toBeInTheDocument();
  });

  it("AC-74: a malformed run id (422) reads as not found, not as 'check the fields'", async () => {
    show({ error: { code: "validation_error", message: "SERVER TEXT" } }, 422);
    renderWithProviders(<RunDetail runId="run1" />);
    expect(await screen.findByRole("alert")).toHaveTextContent("This item no longer exists.");
    expect(screen.queryByText(/Check the fields/)).toBeNull();
  });
});
