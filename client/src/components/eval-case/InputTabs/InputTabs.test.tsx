import { describe, it, expect, afterEach } from "vitest";
import React from "react";
import { cleanup, fireEvent, screen } from "@testing-library/react";
import { renderWithProviders } from "@/test/render";
import { InputTabs } from "./InputTabs";

afterEach(cleanup);

const view = () =>
  renderWithProviders(<InputTabs diff={<p>the diff</p>} meta={<input aria-label="PR title" defaultValue="t" />} />);

describe("InputTabs", () => {
  it("M8-01: tablist, tab and tabpanel roles; Diff is selected and only its panel is visible", () => {
    view();
    expect(screen.getByRole("tablist", { name: "Input" })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "Diff" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("tab", { name: "PR meta" })).toHaveAttribute("aria-selected", "false");
    expect(screen.getByRole("tabpanel", { name: "Diff" })).toHaveTextContent("the diff");
    // The inactive panel is hidden from the accessibility tree but stays mounted (its field keeps its value).
    expect(screen.queryByRole("tabpanel", { name: "PR meta" })).toBeNull();
    expect(screen.getByLabelText("PR title")).toHaveValue("t");
  });

  it("M8-02: a click selects the tab, and the arrow keys move the selection and the focus", () => {
    view();
    fireEvent.click(screen.getByRole("tab", { name: "PR meta" }));
    expect(screen.getByRole("tabpanel", { name: "PR meta" })).toBeVisible();
    expect(screen.queryByRole("tabpanel", { name: "Diff" })).toBeNull();
    const diff = screen.getByRole("tab", { name: "Diff" });
    const meta = screen.getByRole("tab", { name: "PR meta" });
    expect(meta).toHaveAttribute("tabindex", "0");
    expect(diff).toHaveAttribute("tabindex", "-1");
    meta.focus();
    fireEvent.keyDown(meta, { key: "ArrowRight" });
    expect(diff).toHaveAttribute("aria-selected", "true");
    expect(diff).toHaveFocus();
    fireEvent.keyDown(diff, { key: "End" });
    expect(meta).toHaveFocus();
    fireEvent.keyDown(meta, { key: "ArrowLeft" });
    expect(diff).toHaveFocus();
  });
});
