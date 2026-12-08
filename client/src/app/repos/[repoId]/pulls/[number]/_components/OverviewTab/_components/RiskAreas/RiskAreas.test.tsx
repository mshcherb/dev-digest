import React from "react";
import { describe, it, expect, afterEach, vi } from "vitest";
import { screen, cleanup, fireEvent } from "@testing-library/react";
import { renderWithProviders } from "@/test/render";
import { BRIEF } from "@/test/brief-fixture";
import { RiskAreas } from "./RiskAreas";

afterEach(cleanup);

const RISKS = BRIEF.risks.risks;
/** The row button of a risk (its expand button also carries the title, but not the severity first). */
const row = (title: string) => screen.getByRole("button", { name: new RegExp(`^(High|Medium|Low) risk: ${title}`) });

function areas(over: Partial<React.ComponentProps<typeof RiskAreas>> = {}) {
  const onOpen = vi.fn();
  const view = renderWithProviders(<RiskAreas risks={RISKS} loading={false} onOpen={onOpen} {...over} />);
  return { onOpen, ...view };
}

describe("RiskAreas", () => {
  it("AC-07: three severities, three distinct colours, title and first reference in monospace", () => {
    const { container } = areas();
    const colours = ["high", "medium", "low"].map(
      (sev) => (container.querySelector(`[data-severity="${sev}"]`) as HTMLElement).style.color,
    );
    expect(new Set(colours).size).toBe(3);
    const first = row("Retry may double-charge");
    expect(first).toHaveTextContent("src/payments/retry.ts:42");
    expect(screen.getByText("src/payments/retry.ts:42")).toHaveClass("mono");
    // Only the first reference is on the row; the rest wait behind the expand button.
    expect(first).not.toHaveTextContent("charge.ts");
  });

  it("AC-09, AC-10: expand shows the explanation and every reference, a second activation hides them", () => {
    areas();
    const toggle = screen.getByRole("button", { name: "Show details: Retry may double-charge" });
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByText(/no longer checks the stored key/)).not.toBeInTheDocument();

    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByText(/no longer checks the stored key/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "src/payments/retry.ts:42" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "src/payments/charge.ts" })).toBeInTheDocument();

    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByText(/no longer checks the stored key/)).not.toBeInTheDocument();
  });

  it("AC-21: rows and expand controls are native buttons with the severity as text in the name", () => {
    areas();
    const high = row("Retry may double-charge");
    expect(high.tagName).toBe("BUTTON");
    expect(screen.getByRole("button", { name: /Medium risk/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Low risk/ })).toBeInTheDocument();
    for (const toggle of screen.getAllByRole("button", { name: /^Show details/ })) {
      expect(toggle.tagName).toBe("BUTTON");
      expect(toggle).toHaveAttribute("aria-expanded");
    }
  });

  it("AC-70: the title calls onOpen with the first reference, a range reads as its start line", () => {
    const { onOpen } = areas();
    fireEvent.click(row("Retry may double-charge"));
    expect(onOpen).toHaveBeenLastCalledWith("src/payments/retry.ts", 42);
    fireEvent.click(row("Extra lookup per call"));
    expect(onOpen).toHaveBeenLastCalledWith("src/payments/charge.ts", 10);
    fireEvent.click(row("Naming drift"));
    expect(onOpen).toHaveBeenLastCalledWith("src/payments/names.ts", null);
  });

  it("AC-12: no risks → 'No notable risks flagged.'", () => {
    areas({ risks: [] });
    expect(screen.getByText("No notable risks flagged.")).toBeInTheDocument();
  });

  it("AC-03: while generating a skeleton replaces the risks", () => {
    areas({ loading: true });
    expect(screen.getByRole("status", { name: "Generating the brief…" })).toBeInTheDocument();
    expect(screen.queryByText("Retry may double-charge")).not.toBeInTheDocument();
  });

  it("NFR-07: HTML in titles and explanations renders as text", () => {
    const evil = '<img src=x onerror="alert(1)"><script>alert(2)</script>';
    areas({ risks: [{ ...RISKS[0]!, title: evil, explanation: evil }] });
    fireEvent.click(screen.getByRole("button", { name: /^Show details/ }));
    expect(screen.getAllByText(evil, { exact: false }).length).toBeGreaterThanOrEqual(2);
    expect(document.querySelector("img")).toBeNull();
    expect(document.querySelector("script")).toBeNull();
  });
});
