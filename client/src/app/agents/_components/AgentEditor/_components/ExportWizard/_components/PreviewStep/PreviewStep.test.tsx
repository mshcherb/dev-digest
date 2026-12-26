import React from "react";
import { describe, it, expect, afterEach, vi } from "vitest";
import { screen, cleanup, fireEvent } from "@testing-library/react";
import { renderWithProviders } from "@/test/render";
import { PreviewStep, type PreviewStepProps } from "./PreviewStep";

afterEach(cleanup);

const WF = ".github/workflows/devdigest-review.yml";

function setup(over: Partial<PreviewStepProps> = {}) {
  const props: PreviewStepProps = {
    loading: false,
    error: null,
    onRetry: vi.fn(),
    files: [
      { path: WF, contents: "name: x\n", editable: true },
      { path: ".devdigest/skills/auth.md", contents: "<script>alert(1)</script>", editable: false },
    ],
    runnerFiles: [{ path: ".devdigest/runner/index.js", size_bytes: 500 }],
    selectedPath: WF,
    onSelect: vi.fn(),
    workflow: "name: x\n",
    onEditWorkflow: vi.fn(),
    ruleErrors: [],
    ...over,
  };
  renderWithProviders(<PreviewStep {...props} />);
  return props;
}

describe("PreviewStep", () => {
  it("AC-16: shows Generating… while loading", () => {
    setup({ loading: true, files: null });
    expect(screen.getByText("Generating…")).toBeInTheDocument();
  });

  it("AC-93: an error offers Retry", () => {
    const p = setup({ error: new Error("boom"), files: null });
    expect(screen.getByText("boom")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    // the parent is asked to generate again
    expect(p.onRetry).toHaveBeenCalledTimes(1);
  });

  it("AC-16: the workflow carries the editable badge; editing reports the new text", () => {
    const p = setup();
    expect(screen.getAllByText("editable")).toHaveLength(1);
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "name: y\n" } });
    // the edit goes up
    expect(p.onEditWorkflow).toHaveBeenCalledWith("name: y\n");
  });

  it("AC-16: runner files show their size and the read-only label, not contents", () => {
    setup();
    expect(screen.getByText(/500 B · bundled runner, read-only/)).toBeInTheDocument();
  });

  it("AC-62: file contents and rule texts render as text, never as HTML", () => {
    setup({ selectedPath: ".devdigest/skills/auth.md", ruleErrors: [] });
    // a script tag in a skill file is text
    expect(screen.getByLabelText("File contents")).toHaveTextContent("<script>alert(1)</script>");
    expect(document.querySelector("script")).toBeNull();
  });

  it("AC-17: every rule is listed under the editor", () => {
    setup({ ruleErrors: ["grants write-all", "<img src=x onerror=1>"] });
    // both listed, the second as text
    expect(screen.getByText("grants write-all")).toBeInTheDocument();
    expect(screen.getByText("<img src=x onerror=1>")).toBeInTheDocument();
    expect(document.querySelector("img")).toBeNull();
  });

  it("AC-04: the memory file shows the note", () => {
    setup({
      files: [{ path: ".devdigest/memory.jsonl", contents: "", editable: false }],
      selectedPath: ".devdigest/memory.jsonl",
    });
    expect(screen.getByText("Memory arrives in a later lesson")).toBeInTheDocument();
  });
});
