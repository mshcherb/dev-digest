import { describe, it, expect, afterEach } from "vitest";
import React from "react";
import { cleanup, screen } from "@testing-library/react";
import { renderWithProviders } from "@/test/render";
import { PromptDiff } from "./PromptDiff";

afterEach(cleanup);

describe("PromptDiff", () => {
  it("AC-61: added and removed lines carry a sign and a text name, not only colour", () => {
    // AC-94: `+` / `−` plus a hidden name for each changed line; unchanged lines carry none.
    renderWithProviders(
      <PromptDiff
        lines={[
          { kind: "same", text: "keep" },
          { kind: "removed", text: "old rule" },
          { kind: "added", text: "new rule" },
        ]}
      />,
    );
    const rows = screen.getAllByRole("listitem");
    expect(rows).toHaveLength(3);
    expect(rows[0]).toHaveTextContent("keep");
    expect(rows[1]).toHaveTextContent("−Removed line:old rule");
    expect(rows[2]).toHaveTextContent("+Added line:new rule");
    expect(rows[0]).not.toHaveTextContent(/Added line|Removed line/);
  });

  it("AC-61: prompt text is plain text, never markup", () => {
    // A prompt may contain HTML; no element may be created from it.
    renderWithProviders(<PromptDiff lines={[{ kind: "added", text: "<img src=x onerror=alert(1)><b>bold</b>" }]} />);
    expect(document.querySelector("img")).toBeNull();
    expect(document.querySelector("b")).toBeNull();
    expect(screen.getByText("<img src=x onerror=alert(1)><b>bold</b>")).toBeInTheDocument();
  });

  it("AC-61: identical prompts say so", () => {
    // Nothing to diff: a sentence instead of the whole prompt.
    renderWithProviders(<PromptDiff lines={[{ kind: "same", text: "a" }]} />);
    expect(screen.getByText("The system prompts are identical.")).toBeInTheDocument();
    expect(screen.queryByRole("list")).toBeNull();
  });

  it("AC-94: the scrolling list is positioned, so the hidden line names cannot stretch the page", () => {
    renderWithProviders(<PromptDiff lines={[{ kind: "added", text: "new rule" }]} />);
    expect(screen.getByRole("list")).toHaveStyle({ position: "relative", overflow: "auto" });
  });
});
