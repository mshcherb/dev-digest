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
});
