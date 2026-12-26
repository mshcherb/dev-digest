import React from "react";
import { describe, it, expect, afterEach, vi } from "vitest";
import { cleanup, fireEvent, screen, within } from "@testing-library/react";
import type { CiRunDetail } from "@devdigest/shared";
import { mockApi, renderWithProviders } from "@/test/render";
import { ciRun } from "@/test/ci-run-fixture";
import { CiRunDetails } from "./CiRunDetails";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function detail(over: Partial<CiRunDetail> = {}): CiRunDetail {
  return {
    ...ciRun(),
    dependencies: { "@devdigest/agent-runner": "1.0.0" },
    digest_status: "matched",
    error: null,
    findings: [
      {
        id: "f1",
        severity: "CRITICAL",
        category: "security",
        title: "SQL injection",
        file: "src/db.ts",
        start_line: 12,
        end_line: 12,
        confidence: 0.9,
        rationale: "r",
        suggestion: null,
      } as unknown as CiRunDetail["findings"][number],
    ],
    ...over,
  };
}

function open(body: CiRunDetail | null, status = 200) {
  const http = mockApi({
    "GET /ci/runs/r1": () =>
      status === 200 ? { body } : { status, body: { error: { code: "internal_error", message: "x" } } },
  });
  renderWithProviders(<CiRunDetails runId="r1" onClose={vi.fn()} />);
  return http;
}

describe("CiRunDetails", () => {
  it("AC-59: shows the short SHA, attempt, manifest version, model, runner, dependencies, digest and findings", async () => {
    open(detail({ actions_run_attempt: 3 }));
    expect(await screen.findByText("abcdef0")).toBeInTheDocument();
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByText("v2")).toBeInTheDocument();
    expect(within(dialog).getByText("3")).toBeInTheDocument();
    expect(within(dialog).getByText("anthropic/claude")).toBeInTheDocument();
    expect(within(dialog).getByText("1.2.3")).toBeInTheDocument();
    expect(within(dialog).getByText("@devdigest/agent-runner 1.0.0")).toBeInTheDocument();
    expect(within(dialog).getByText("Matched")).toBeInTheDocument();
    expect(within(dialog).getByText("SQL injection")).toBeInTheDocument();
    expect(within(dialog).getByText("src/db.ts:12")).toBeInTheDocument();
  });

  it("AC-59: copies the full commit SHA", async () => {
    const writeText = vi.fn(() => Promise.resolve());
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    open(detail());
    fireEvent.click(await screen.findByRole("button", { name: "Copy commit SHA" }));
    expect(writeText).toHaveBeenCalledWith("abcdef0123456789abcdef0123456789abcdef01");
    expect(await screen.findByRole("button", { name: "Copied" })).toBeInTheDocument();
  });

  it("AC-59: a failed run shows its error text", async () => {
    open(detail({ status: "failed", error: "runner crashed", findings: [] }));
    expect(await screen.findByText("runner crashed")).toBeInTheDocument();
  });

  it("AC-94: without stored findings it says they are on the host and links the job", async () => {
    open(detail({ findings: [] }));
    expect(await screen.findByText("Findings are on GitHub")).toBeInTheDocument();
    const link = screen.getByRole("link", { name: "Open the job on GitHub" });
    expect(link).toHaveAttribute("rel", "noopener noreferrer");
    expect(link).toHaveAttribute("target", "_blank");
  });

  it("AC-62: hostile finding, error and dependency texts render as text", async () => {
    const evil = "<img src=x onerror=alert(1)>";
    const f = detail().findings[0]!;
    open(detail({ error: evil, dependencies: { [evil]: "1" }, findings: [{ ...f, title: evil, file: evil }] }));
    expect(await screen.findAllByText(evil, { exact: false })).not.toHaveLength(0);
    expect(document.querySelector("img")).toBeNull();
  });

  it("AC-59: a failed load shows an error with Retry", async () => {
    open(null, 500);
    expect(await screen.findByText("Could not load the run")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Retry" })).toBeInTheDocument();
  });
});
