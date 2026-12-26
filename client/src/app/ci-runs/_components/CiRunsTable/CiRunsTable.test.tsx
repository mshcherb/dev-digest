import React from "react";
import { describe, it, expect, afterEach, vi } from "vitest";
import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import type { Repo, RunTrace } from "@devdigest/shared";
import { mockApi, renderWithProviders } from "@/test/render";
import { ciRun } from "@/test/ci-run-fixture";
import { CiRunsTable } from "./CiRunsTable";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const REPOS = [{ id: "repo1", full_name: "acme/api" }] as Repo[];

function renderTable(rows = [ciRun()], extra: Partial<React.ComponentProps<typeof CiRunsTable>> = {}) {
  const props = { rows, repos: REPOS, hasMore: false, loadingMore: false, onLoadMore: vi.fn(), onOpen: vi.fn(), ...extra };
  renderWithProviders(<CiRunsTable {...props} />);
  return props;
}

describe("CiRunsTable", () => {
  it("AC-53: shows the columns and one row of values", () => {
    renderTable();
    for (const c of ["Timestamp", "Repository", "Pull request", "Agent", "Source", "Verdict", "Duration", "Findings", "Cost", "Status", "Job"]) {
      expect(screen.getByRole("columnheader", { name: c })).toBeInTheDocument();
    }
    const row = screen.getAllByRole("row")[1]!;
    expect(within(row).getByText("acme/api")).toBeInTheDocument();
    expect(within(row).getByText("Security Reviewer")).toBeInTheDocument();
    expect(within(row).getByText("GitHub Actions")).toBeInTheDocument();
    expect(within(row).getByText("1 m 05 s")).toBeInTheDocument();
    expect(within(row).getByText("1 critical")).toBeInTheDocument();
    expect(within(row).getByText("2 warning")).toBeInTheDocument();
    expect(within(row).getByText("3 suggestion")).toBeInTheDocument();
    expect(within(row).getByText("$0.012")).toBeInTheDocument();
  });

  it.each([
    ["succeeded", "Succeeded"],
    ["no_findings", "No findings"],
    ["failed", "Failed"],
  ] as const)("AC-54: status %s is labelled %s", (status, label) => {
    renderTable([ciRun({ status })]);
    expect(screen.getByText(label)).toBeInTheDocument();
  });

  it.each([
    ["approve", "Approve"],
    ["comment", "Comment"],
    ["request_changes", "Request changes"],
  ] as const)("AC-54: verdict %s is labelled %s", (verdict, label) => {
    renderTable([ciRun({ verdict })]);
    expect(screen.getByText(label)).toBeInTheDocument();
  });

  it("AC-54: unknown duration, cost, findings, verdict and PR show dashes", () => {
    renderTable([
      ciRun({ status: "failed", verdict: null, duration_ms: null, cost_usd: null, findings_count: null, pr_number: null, pr_title: null }),
    ]);
    const row = screen.getAllByRole("row")[1]!;
    // PR, verdict, duration, findings, cost
    expect(within(row).getAllByText("—")).toHaveLength(5);
  });

  it("AC-63: no PR number shows a dash; an imported PR links inside the studio, another one to its host", () => {
    renderTable([
      ciRun({ id: "a", pr_id: "p1", pr_number: 7, job_url: null }),
      ciRun({ id: "b", pr_id: null, pr_number: 8, job_url: null }),
      ciRun({ id: "c", pr_number: null, pr_id: null, job_url: null }),
    ]);
    expect(screen.getByRole("link", { name: "#7" })).toHaveAttribute("href", "/repos/repo1/pulls/7");
    const external = screen.getByRole("link", { name: "#8" });
    expect(external).toHaveAttribute("href", "https://github.com/acme/api/pull/8");
    expect(external).toHaveAttribute("target", "_blank");
    expect(external).toHaveAttribute("rel", "noopener noreferrer");
    expect(screen.getAllByRole("link")).toHaveLength(2);
  });

  it("AC-60: the Job link opens in a new tab without opener and referrer; absent without a URL", () => {
    renderTable([ciRun({ id: "a" }), ciRun({ id: "b", job_url: null }), ciRun({ id: "c", job_url: "javascript:alert(1)" })]);
    const jobs = screen.getAllByRole("link", { name: "Job" });
    expect(jobs).toHaveLength(1);
    expect(jobs[0]).toHaveAttribute("href", "https://github.com/acme/api/actions/runs/99");
    expect(jobs[0]).toHaveAttribute("target", "_blank");
    expect(jobs[0]).toHaveAttribute("rel", "noopener noreferrer");
  });

  it("AC-62: a hostile PR title, agent and repository render as text", () => {
    const evil = "<img src=x onerror=alert(1)>";
    renderTable([ciRun({ pr_title: evil, agent_name: evil, repo: evil })]);
    expect(screen.getAllByText(evil, { exact: false }).length).toBeGreaterThan(0);
    expect(document.querySelector("img")).toBeNull();
  });

  it("AC-59: the Details action asks to open the details of that run", () => {
    const props = renderTable([ciRun({ id: "r9" })]);
    fireEvent.click(screen.getByRole("button", { name: "Details" }));
    expect(props.onOpen).toHaveBeenCalledWith("r9");
  });

  it("AC-80: Load more is shown only while older rows exist and asks for the next page", () => {
    const props = renderTable([ciRun()], { hasMore: true });
    fireEvent.click(screen.getByRole("button", { name: "Load more" }));
    expect(props.onLoadMore).toHaveBeenCalledTimes(1);
    cleanup();
    renderTable([ciRun()], { hasMore: false });
    expect(screen.queryByRole("button", { name: "Load more" })).toBeNull();
  });

  // A CI trace as stored by the ingest (AC-43): source ci, no prompt data, no tool calls, log filled.
  function ciTrace(over: Partial<RunTrace> = {}): RunTrace {
    return {
      config: { agent: "Security Reviewer", version: "2", provider: "anthropic", model: "claude-ci-model", pr: 7, source: "ci" },
      stats: { duration_ms: 65_000, tokens_in: 100, tokens_out: 50, cost_usd: 0.0123, findings: 6, grounding: "6/6 passed" },
      prompt_assembly: { system: "", skills: null, memory: null, specs: null, user: "" },
      tool_calls: [],
      raw_output: "",
      memory_pulled: [],
      specs_read: [],
      log: [{ t: "00.01", kind: "result", msg: "CI verification: all findings grounded" }],
      ...over,
    };
  }

  const traceRoute = (id: string, trace: RunTrace = ciTrace()) => ({ [`GET /runs/${id}/trace`]: () => ({ body: trace }) });

  it("AC-61: Trace opens the shared run trace drawer with the trace of that CI run, then Close removes it", async () => {
    const http = mockApi(traceRoute("r9"));
    renderTable([ciRun({ id: "r9" })]);
    expect(screen.queryByRole("dialog")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Trace" }));

    const dialog = await screen.findByRole("dialog");
    // The trace of THIS run is loaded and rendered by the shared drawer.
    expect(await within(dialog).findByText("Configuration")).toBeInTheDocument();
    expect(within(dialog).getByText("claude-ci-model")).toBeInTheDocument();
    expect(http.sent("GET", "/runs/r9/trace")).toHaveLength(1);
    // Title context: agent and PR number of the CI run.
    expect(within(dialog).getByText("Agent run · Security Reviewer")).toBeInTheDocument();
    expect(within(dialog).getByText("PR #7 · completed")).toBeInTheDocument();

    fireEvent.click(within(dialog).getByRole("button", { name: "Close" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("AC-61: the drawer of a CI run is not in live mode (no Stop run, no event stream, trace tab first)", async () => {
    const http = mockApi(traceRoute("r9"));
    renderTable([ciRun({ id: "r9" })]);
    fireEvent.click(screen.getByRole("button", { name: "Trace" }));
    const dialog = await screen.findByRole("dialog");
    expect(await within(dialog).findByText("Configuration")).toBeInTheDocument();
    expect(within(dialog).queryByRole("button", { name: "Stop run" })).toBeNull();
    expect(within(dialog).queryByPlaceholderText("Filter log…")).toBeNull();
    expect(within(dialog).queryByText(/running/)).toBeNull();
    expect(http.requests.filter((r) => r.path.endsWith("/events"))).toHaveLength(0);
  });

  it("AC-61: a CI run without a PR number still opens the drawer, titled by agent only", async () => {
    mockApi(traceRoute("r5"));
    renderTable([ciRun({ id: "r5", pr_number: null, pr_id: null, pr_title: null })]);
    fireEvent.click(screen.getByRole("button", { name: "Trace" }));
    const dialog = await screen.findByRole("dialog");
    expect(await within(dialog).findByText("Configuration")).toBeInTheDocument();
    expect(within(dialog).getByText("Agent run · Security Reviewer")).toBeInTheDocument();
    expect(within(dialog).getByText("completed")).toBeInTheDocument();
    expect(within(dialog).queryByText(/PR #/)).toBeNull();
  });

  it("AC-61: Trace on another row opens the drawer of that row's run", async () => {
    const other = ciTrace({ config: { agent: "Style Reviewer", provider: "anthropic", model: "other-model", pr: 8, source: "ci" } });
    const http = mockApi({ ...traceRoute("a"), ...traceRoute("b", other) });
    renderTable([ciRun({ id: "a", agent_name: "Security Reviewer" }), ciRun({ id: "b", agent_name: "Style Reviewer", pr_number: 8 })]);
    fireEvent.click(screen.getAllByRole("button", { name: "Trace" })[1]!);
    const dialog = await screen.findByRole("dialog");
    expect(await within(dialog).findByText("other-model")).toBeInTheDocument();
    expect(within(dialog).getByText("Agent run · Style Reviewer")).toBeInTheDocument();
    expect(http.sent("GET", "/runs/a/trace")).toHaveLength(0);
    expect(http.sent("GET", "/runs/b/trace")).toHaveLength(1);
  });

  it("AC-43: the CI trace shows configuration, stats and log filled and the prompt, tool calls and raw output empty", async () => {
    mockApi(traceRoute("r9"));
    renderTable([ciRun({ id: "r9" })]);
    fireEvent.click(screen.getByRole("button", { name: "Trace" }));
    const dialog = await screen.findByRole("dialog");
    // configuration
    expect(await within(dialog).findByText("claude-ci-model")).toBeInTheDocument();
    expect(within(dialog).getByText("anthropic")).toBeInTheDocument();
    // stats
    expect(within(dialog).getByText("$0.012")).toBeInTheDocument();
    expect(within(dialog).getByText("6/6 passed")).toBeInTheDocument();
    // empty prompt assembly and tool calls
    expect(within(dialog).getByText("Prompt not recorded for CI runs")).toBeInTheDocument();
    expect(within(dialog).getByText("No tool calls recorded.")).toBeInTheDocument();
    expect(within(dialog).queryByText("System")).toBeNull();
    // log lines recording the verification result (log tab)
    fireEvent.click(within(dialog).getByText("log"));
    expect(await within(dialog).findByText("CI verification: all findings grounded")).toBeInTheDocument();
  });

  it("AC-43: a failing trace request leaves the drawer open with its own empty state", async () => {
    mockApi({ "GET /runs/r9/trace": () => ({ status: 500, body: { error: { code: "internal_error", message: "x" } } }) });
    renderTable([ciRun({ id: "r9" })]);
    fireEvent.click(screen.getByRole("button", { name: "Trace" }));
    const dialog = await screen.findByRole("dialog");
    expect(await within(dialog).findByText("No trace available yet.")).toBeInTheDocument();
    expect(within(dialog).getByText("Agent run · Security Reviewer")).toBeInTheDocument();
  });
});
