import React from "react";
import { describe, it, expect, afterEach, vi } from "vitest";
import { cleanup, fireEvent, screen, within } from "@testing-library/react";
import type { Repo } from "@devdigest/shared";
import { renderWithProviders } from "@/test/render";
import { ciRun } from "@/test/ci-run-fixture";
import { CiRunsTable } from "./CiRunsTable";

afterEach(cleanup);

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

  it("AC-61: Trace opens the run", () => {
    const props = renderTable([ciRun({ id: "r9" })]);
    fireEvent.click(screen.getByRole("button", { name: "Trace" }));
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
});
