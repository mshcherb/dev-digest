import { describe, it, expect, afterEach } from "vitest";
import React from "react";
import { cleanup, fireEvent, screen, within } from "@testing-library/react";
import { renderWithProviders } from "@/test/render";
import { caseResult } from "@/test/eval-run-fixture";
import { CaseResult } from "./CaseResult";

afterEach(cleanup);

describe("CaseResult", () => {
  it("AC-55: shows kind, result, expected and got, expectations with outcomes and the kept finding with its label", () => {
    // A passed must-find case: one expectation matched by one labelled finding.
    renderWithProviders(<CaseResult result={caseResult()} />);
    const card = within(screen.getByRole("region", { name: "Case Null check" }));
    expect(card.getByText("Must find")).toBeInTheDocument();
    expect(card.getByText("Passed")).toBeInTheDocument();
    expect(card.getByText("expected 1, got 1")).toBeInTheDocument();
    expect(card.getAllByText("src/a.ts:2-2")).toHaveLength(2); // the expectation and the finding
    expect(card.getAllByText("Matched")).toHaveLength(2); // the expectation outcome and the finding label
    expect(card.getByText("Possible null")).toBeInTheDocument();
    expect(card.getByText("PR #7 · PR title")).toBeInTheDocument();
  });

  it("AC-53: a case without a PR title reads like the case dialog, never a dangling 'PR ·'", () => {
    // Title empty: the number alone, or "No PR title"; title without number: the title alone.
    const base = caseResult();
    const pr = (number: number | null, title: string) => ({ ...base.pr!, number, title });
    const show = (number: number | null, title: string) => {
      cleanup();
      renderWithProviders(<CaseResult result={caseResult({ pr: pr(number, title) })} />);
    };
    show(null, "");
    expect(screen.getByText("No PR title")).toBeInTheDocument();
    show(7, "");
    expect(screen.getByText("PR #7")).toBeInTheDocument();
    show(null, "Only title");
    expect(screen.getByText("Only title")).toBeInTheDocument();
    expect(screen.queryByText(/^PR ·/)).toBeNull();
  });

  it("AC-47: a valid empty answer reads 'got 0' and is not an error", () => {
    // Scored with zero findings: expected 1, got 0, a missed expectation, no error text.
    const r = caseResult({
      passed: false,
      got: 0,
      kept: [],
      expectations: [{ file: "src/a.ts", start_line: 2, end_line: 2, severity: null, category: null, title: null, outcome: "missed" }],
    });
    renderWithProviders(<CaseResult result={r} />);
    expect(screen.getByText("expected 1, got 0")).toBeInTheDocument();
    expect(screen.getByText("Not passed")).toBeInTheDocument();
    expect(screen.getByText("No findings (got 0)")).toBeInTheDocument();
    expect(screen.getByText("Missed")).toBeInTheDocument();
    expect(screen.queryByText("Error")).toBeNull();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("AC-47: an errored case reads 'Error' with its reason and no 'got' count", () => {
    // Error is distinct from got 0: there is no expected/got line and the reason is our text.
    const r = caseResult({ status: "error", error_reason: "timeout", passed: null, expected: null, got: null, kept: [] });
    renderWithProviders(<CaseResult result={r} />);
    expect(screen.getByRole("alert")).toHaveTextContent("Error: The model did not answer in time.");
    expect(screen.queryByText(/got \d/)).toBeNull();
    expect(screen.queryByText("No findings (got 0)")).toBeNull();
  });

  it("AC-49: an unknown error reason falls back to a generic text, never the raw code", () => {
    // A newer server may send a reason this client does not know.
    const r = caseResult({ status: "error", error_reason: "brand_new" as never, passed: null, expected: null, got: null, kept: [] });
    renderWithProviders(<CaseResult result={r} />);
    expect(screen.getByRole("alert")).toHaveTextContent("The case failed for an unknown reason.");
    expect(screen.queryByText(/brand_new/)).toBeNull();
  });

  it("AC-41: duplicates and unlabelled findings carry their label in text", () => {
    // The label is a word beside the finding, not a colour.
    const base = caseResult().kept[0]!;
    const r = caseResult({
      kept: [
        { ...base, title: "One", label: "duplicate", expectation_index: 0 },
        { ...base, title: "Two", label: "unlabelled", expectation_index: null },
        { ...base, title: "Three", label: "violation", expectation_index: 0 },
      ],
    });
    renderWithProviders(<CaseResult result={r} />);
    expect(screen.getByText("Duplicate")).toBeInTheDocument();
    expect(screen.getByText("Unlabelled")).toBeInTheDocument();
    expect(screen.getByText("Violation")).toBeInTheDocument();
  });

  it("AC-44: a dropped finding is listed with its reason", () => {
    // The reason comes from the grounding step and is shown as a plain sentence.
    const base = caseResult().kept[0]!;
    const { label: _l, expectation_index: _e, ...finding } = base;
    const r = caseResult({ dropped: [{ ...finding, title: "Invented line", reason: "line 99 is outside the diff" }] });
    renderWithProviders(<CaseResult result={r} />);
    expect(screen.getByText("Dropped findings")).toBeInTheDocument();
    expect(screen.getByText("Invented line")).toBeInTheDocument();
    expect(screen.getByText("Dropped: line 99 is outside the diff")).toBeInTheDocument();
  });

  it("AC-53: a running run's case has no pr or diff and renders without crashing", () => {
    // The progress view sends null pr and diff; a pending case says it is waiting.
    const r = caseResult({ pr: null, diff: null, status: "pending", passed: null, expected: null, got: null, kept: [], expectations: [] });
    renderWithProviders(<CaseResult result={r} />);
    expect(screen.getByText("Pending")).toBeInTheDocument();
    expect(screen.getByText("Waiting for the model")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Show diff" })).toBeNull();
  });

  it("AC-94: the result is a word, and the icon is hidden from assistive tech", () => {
    // Pass, not pass, error: each has text; colour is not the only signal.
    const { container } = renderWithProviders(<CaseResult result={caseResult()} />);
    expect(screen.getByText("Passed")).toBeInTheDocument();
    expect(container.querySelector("[data-case-status] svg")?.closest("[aria-hidden='true']")).not.toBeNull();
  });

  it("AC-94: the diff toggle is a named button with aria-expanded and shows signs with text", () => {
    // Signs of changed lines have accessible names; the diff is read on demand.
    renderWithProviders(<CaseResult result={caseResult()} />);
    const toggle = screen.getByRole("button", { name: "Show diff" });
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByRole("img", { name: "Added line" })).toBeNull();
    fireEvent.click(toggle);
    expect(screen.getByRole("button", { name: "Hide diff" })).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByRole("img", { name: "Added line" })).toBeInTheDocument();
    expect(screen.getByText("expected")).toBeInTheDocument();
  });

  it("NFR-06: markup in findings, titles, reasons, names and the diff is plain text", () => {
    // `<script>` and `<img onerror>` in any untrusted field create no element.
    const evil = "<img src=x onerror=alert(1)><script>boom()</script>";
    const base = caseResult().kept[0]!;
    const { label: _l, expectation_index: _e, ...finding } = base;
    const r = caseResult({
      name: evil,
      diff: `diff --git a/a.ts b/a.ts\n--- a/a.ts\n+++ b/a.ts\n@@ -1,1 +1,2 @@\n a\n+${evil}`,
      expectations: [{ file: "a.ts", start_line: 2, end_line: 2, severity: null, category: null, title: evil, outcome: "matched" }],
      kept: [{ ...base, title: evil, rationale: evil, suggestion: evil }],
      dropped: [{ ...finding, title: evil, reason: evil }],
    });
    renderWithProviders(<CaseResult result={r} />);
    fireEvent.click(screen.getByRole("button", { name: "Show diff" }));
    expect(document.querySelector("img[src='x']")).toBeNull();
    expect(document.querySelector("script")).toBeNull();
    expect(screen.getAllByText(evil, { exact: false }).length).toBeGreaterThan(3);
  });
});
