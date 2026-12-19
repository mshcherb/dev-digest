import { describe, it, expect, afterEach } from "vitest";
import React from "react";
import { cleanup, render, screen } from "@testing-library/react";
import { MetricTile } from "./MetricTile";

afterEach(cleanup);

describe("MetricTile", () => {
  it("AC-65: shows the label, the value and the note as text, grouped under the label", () => {
    render(<MetricTile label="Grounding pass rate" value="75%" note="3 invalid citations" />);
    const tile = screen.getByRole("group", { name: "Grounding pass rate" });
    expect(tile).toHaveTextContent("75%");
    expect(tile).toHaveTextContent("3 invalid citations");
  });

  it("AC-73: shows a delta line only when it is given, as the caller worded it", () => {
    const { rerender } = render(<MetricTile label="Recall" value="80%" />);
    expect(screen.getByRole("group", { name: "Recall" })).toHaveTextContent(/^Recall80%$/);
    rerender(<MetricTile label="Recall" value="80%" delta="+5 pts" />);
    expect(screen.getByRole("group", { name: "Recall" })).toHaveTextContent("+5 pts");
  });

  it("M3: a delta with a direction gets an arrow and a colour, and the words stay", () => {
    const { rerender } = render(<MetricTile label="Recall" value="80%" delta="+5 pts · up from the previous run" deltaDirection="up" />);
    const line = screen.getByText(/up from the previous run/);
    expect(line).toHaveTextContent("↑ +5 pts · up from the previous run");
    expect(line.style.color).toBe("var(--ok)");
    expect(screen.getByTestId("delta-arrow")).toHaveAttribute("aria-hidden", "true");
    rerender(<MetricTile label="Recall" value="75%" delta="−5 pts · down from the previous run" deltaDirection="down" />);
    expect(screen.getByText(/down from the previous run/)).toHaveTextContent("↓");
    expect(screen.getByText(/down from the previous run/).style.color).toBe("var(--crit)");
  });

  it("M3: a delta without a direction (a reason) has no arrow", () => {
    render(<MetricTile label="Recall" value="80%" delta="No change shown: there is no previous finished full run." />);
    expect(screen.queryByTestId("delta-arrow")).toBeNull();
  });

  it("M3: a trend of two or more points draws a decorative sparkline; fewer draws none", () => {
    const { rerender } = render(<MetricTile label="Recall" value="80%" trend={{ data: [0.2, 0.8], color: "var(--ok)" }} />);
    const spark = screen.getByTestId("tile-trend");
    expect(spark).toHaveAttribute("aria-hidden", "true");
    expect(spark.querySelector("path")).not.toBeNull();
    rerender(<MetricTile label="Recall" value="80%" trend={{ data: [0.8], color: "var(--ok)" }} />);
    expect(screen.queryByTestId("tile-trend")).toBeNull();
  });

  it("M5: shows the earlier value before the large one, and a rise can be painted bad", () => {
    render(<MetricTile label="Cost" from="$0.200" value="$0.500" delta="+$0.300" deltaDirection="up" deltaTone="bad" />);
    expect(screen.getByRole("group", { name: "Cost" })).toHaveTextContent("$0.200 →$0.500");
    const line = screen.getByText(/\+\$0\.300/);
    expect(line).toHaveTextContent("↑ +$0.300");
    expect(line.style.color).toBe("var(--crit)");
  });
});
