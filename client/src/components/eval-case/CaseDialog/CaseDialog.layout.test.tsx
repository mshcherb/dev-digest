import { describe, it, expect, afterEach, vi } from "vitest";
import React from "react";
import { cleanup, fireEvent, screen, within } from "@testing-library/react";
import { QueryClient } from "@tanstack/react-query";
import type { AgentEvalCase } from "@devdigest/shared";
import { mockApi, renderWithProviders } from "@/test/render";
import { CaseDialog } from "./CaseDialog";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const CASE: AgentEvalCase = {
  id: "c1",
  agent_id: "ag1",
  name: "My case",
  kind: "must_find",
  state: "confirmed",
  note: "",
  pr: { number: 7, title: "<b>PR title</b>", author: "ann", body: "<img src=x onerror=alert(1)>" },
  diff: "diff --git a/src/a.ts b/src/a.ts\n--- a/src/a.ts\n+++ b/src/a.ts\n@@ -1,2 +1,2 @@\n a\n-old\n+new",
  expectations: [{ file: "src/a.ts", start_line: 2, end_line: 2, severity: "warning", category: "bug", title: "Null deref" }],
  provenance: null,
  content_hash: "h",
  created_at: "2026-12-17T10:00:00Z",
  updated_at: "2026-12-17T10:00:00Z",
};
const RESULT = { run_id: "r1", status: "scored", error_reason: null, passed: false, expected: 1, got: 0, edited_since: false, started_at: "2026-12-17T12:00:00.000Z" };
const routes = {
  "GET /eval-cases/c1": () => ({ body: CASE }),
  "GET /agents/ag1/eval-runs": () => ({ body: { runs: [], next_cursor: null } }),
  "GET /agents/ag1/eval-cases": () => ({
    body: { cases: [{ ...CASE, latest: RESULT }], confirmed: 1, passing: 0 },
  }),
};

describe("CaseDialog layout (M8)", () => {
  it("M8-03: the Input tabs hold the diff and the PR meta as plain text; the expectations are in the other column", async () => {
    mockApi(routes);
    renderWithProviders(<CaseDialog caseId="c1" onClose={() => {}} />);
    const diffPanel = await screen.findByRole("tabpanel", { name: "Diff" });
    expect(within(diffPanel).getByRole("heading", { name: "src/a.ts" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("tab", { name: "PR meta" }));
    const meta = screen.getByRole("tabpanel", { name: "PR meta" });
    expect(within(meta).getByText("PR #7 · <b>PR title</b>")).toBeInTheDocument();
    expect(within(meta).getByText("<img src=x onerror=alert(1)>")).toBeInTheDocument();
    expect(document.body.querySelector("b, img")).toBeNull();
    // Expectations are outside the Input tabs.
    expect(within(meta).queryByText("Null deref")).toBeNull();
    expect(within(diffPanel).queryByText("Null deref")).toBeNull();
    expect(screen.getByText("Null deref")).toBeInTheDocument();
  });

  it("M8-04: + and − rows carry the theme colours and keep the sign as text", async () => {
    mockApi(routes);
    renderWithProviders(<CaseDialog caseId="c1" onClose={() => {}} />);
    await screen.findByRole("tabpanel", { name: "Diff" });
    const add = document.querySelector<HTMLElement>("[data-kind=add]")!;
    const del = document.querySelector<HTMLElement>("[data-kind=del]")!;
    expect(add.style.background).toContain("var(--code-add)");
    expect(add.style.boxShadow).toContain("var(--code-add-text)");
    expect(del.style.background).toContain("var(--code-del)");
    expect(within(add).getByRole("img", { name: "Added line" })).toHaveTextContent("+");
    expect(within(del).getByRole("img", { name: "Removed line" })).toHaveTextContent("−");
  });

  it("M8-05: the last-run strip shows the verdict, expected/got and the time; the cost is not offered", async () => {
    mockApi(routes);
    renderWithProviders(<CaseDialog caseId="c1" onClose={() => {}} />);
    const strip = await screen.findByText("Not passed · expected 1, got 0");
    const section = strip.closest("[data-role=latest-result]") as HTMLElement;
    expect(section).not.toBeNull();
    expect(within(section).getByText(/Run started/)).toBeInTheDocument();
    expect(section.textContent).not.toContain("$");
  });

  it("M8-06: the subtitle names the agent only when it is already cached", async () => {
    mockApi(routes);
    renderWithProviders(<CaseDialog caseId="c1" onClose={() => {}} />);
    expect(await screen.findByText("Simulate a PR and assert the expected output")).toBeInTheDocument();
    cleanup();
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    client.setQueryData(["agent", "ag1"], { id: "ag1", name: "General Reviewer" });
    const m = mockApi(routes);
    renderWithProviders(<CaseDialog caseId="c1" onClose={() => {}} />, { client });
    expect(await screen.findByText("General Reviewer · simulate a PR and assert the expected output")).toBeInTheDocument();
    expect(m.sent("GET", "/agents/ag1")).toHaveLength(0);
  });

  it("M8-07: a rejected diff shows the Diff tab again when the PR meta tab was open", async () => {
    mockApi({
      ...routes,
      "PATCH /eval-cases/c1": () => ({
        status: 422,
        body: { error: { code: "validation_error", message: "bad", details: { reason: "no_readable_file", field: "diff" } } },
      }),
    });
    renderWithProviders(<CaseDialog caseId="c1" onClose={() => {}} />);
    fireEvent.click(await screen.findByRole("button", { name: "Edit" }));
    fireEvent.change(await screen.findByLabelText("Unified diff"), { target: { value: "x\n@@ -1 +1 @@" } });
    fireEvent.click(screen.getByRole("tab", { name: "PR meta" }));
    expect(screen.getByRole("tab", { name: "PR meta" })).toHaveAttribute("aria-selected", "true");
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await vi.waitFor(() => expect(screen.getByRole("tab", { name: "Diff" })).toHaveAttribute("aria-selected", "true"));
  });
});
