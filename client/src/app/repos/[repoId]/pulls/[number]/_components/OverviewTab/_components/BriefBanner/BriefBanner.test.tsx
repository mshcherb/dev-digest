import React from "react";
import { describe, it, expect, afterEach, vi } from "vitest";
import { screen, cleanup, fireEvent } from "@testing-library/react";
import { renderWithProviders } from "@/test/render";
import { BRIEF } from "@/test/brief-fixture";
import { BriefBanner } from "./BriefBanner";

afterEach(cleanup);

const FACTS = { verdict: "request_changes", score: 61, findingsCount: 3, blockers: 1 } as const;

function banner(over: Partial<React.ComponentProps<typeof BriefBanner>> = {}) {
  const onRefresh = vi.fn();
  renderWithProviders(
    <BriefBanner brief={BRIEF} stale={false} facts={FACTS} pending={false} onRefresh={onRefresh} {...over} />,
  );
  return onRefresh;
}

describe("BriefBanner", () => {
  it("AC-14: shows the newest review's verdict, findings count, blockers and PR score", () => {
    banner();
    expect(screen.getByText("Request changes")).toBeInTheDocument();
    expect(screen.getByText("3 findings · 1 blockers")).toBeInTheDocument();
    expect(screen.getByText("PR SCORE")).toBeInTheDocument();
  });

  it("AC-15: summary, refresh button and the cost line", () => {
    const onRefresh = banner();
    expect(screen.getByText(BRIEF.summary)).toBeInTheDocument();
    expect(screen.getByText("$0.0042 · 6.1k→0.9k")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Refresh brief" }));
    expect(onRefresh).toHaveBeenCalledTimes(1);
  });

  it("AC-16: null cost shows tokens only", () => {
    banner({ brief: { ...BRIEF, meta: { ...BRIEF.meta, cost_usd: null, tokens_out: 940 } } });
    expect(screen.getByText("6.1k→0.9k")).toBeInTheDocument();
    expect(screen.queryByText(/\$/)).not.toBeInTheDocument();
  });

  it("AC-17: no review → no verdict, counts or score", () => {
    banner({ facts: null });
    expect(screen.getByText(BRIEF.summary)).toBeInTheDocument();
    expect(screen.queryByText("Request changes")).not.toBeInTheDocument();
    expect(screen.queryByText(/findings/)).not.toBeInTheDocument();
    expect(screen.queryByText("PR SCORE")).not.toBeInTheDocument();
  });

  it("AC-33: a stale brief shows Outdated and keeps refresh", () => {
    banner({ stale: true });
    expect(screen.getByText("Outdated")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Refresh brief" })).toBeEnabled();
  });

  it("AC-04: while generating the summary is a skeleton and refresh is disabled", () => {
    banner({ pending: true });
    expect(screen.queryByText(BRIEF.summary)).not.toBeInTheDocument();
    expect(screen.getByRole("status", { name: "Generating the brief…" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Refresh brief" })).toBeDisabled();
  });

  it("NFR-07: <script> and <img onerror> in the summary render as text, no script or img element", () => {
    const summary = '<script>alert(1)</script><img src=x onerror="alert(2)">';
    banner({ brief: { ...BRIEF, summary } });
    expect(screen.getByText(summary)).toBeInTheDocument();
    expect(document.querySelector("script")).toBeNull();
    expect(document.querySelector("img")).toBeNull();
  });
});
