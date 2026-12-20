import { describe, it, expect, afterEach } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { MetricBar } from "./MetricBar";

afterEach(cleanup);

describe("MetricBar", () => {
  it("AC-94: prints the percentage as text next to the bar", () => {
    render(<MetricBar ratio={0.75} />);
    expect(screen.getByText("75%")).toBeInTheDocument();
    expect(screen.getByTestId("metric-bar")).toHaveAttribute("aria-hidden", "true");
  });

  it("fills the bar to the ratio and takes its colour from a theme variable by threshold", () => {
    const { rerender } = render(<MetricBar ratio={0.9} />);
    const fill = () => screen.getByTestId("metric-bar").firstElementChild as HTMLElement;
    expect(fill().style.width).toBe("90%");
    expect(fill().style.background).toBe("var(--ok)");
    rerender(<MetricBar ratio={0.65} />);
    expect(fill().style.background).toBe("var(--warn)");
    rerender(<MetricBar ratio={0.2} />);
    expect(fill().style.background).toBe("var(--crit)");
  });

  it("AC-43: an unknown value is 'n/a' with no bar, never an empty red one", () => {
    render(<MetricBar ratio={null} />);
    expect(screen.getByText("n/a")).toBeInTheDocument();
    expect(screen.queryByTestId("metric-bar")).toBeNull();
  });
});
