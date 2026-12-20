import { describe, it, expect, afterEach, vi } from "vitest";
import React from "react";
import { cleanup, fireEvent, screen } from "@testing-library/react";
import type { AgentEvalExpectation } from "@devdigest/shared";
import { renderWithProviders } from "@/test/render";
import { ExpectationFields } from "./ExpectationFields";

afterEach(cleanup);

const one = (over: Partial<AgentEvalExpectation> = {}): AgentEvalExpectation => ({
  file: "src/a.ts",
  start_line: 2,
  end_line: 3,
  severity: "warning",
  category: "bug",
  title: "Null deref",
  ...over,
});

function Harness({ initial, error }: { initial: AgentEvalExpectation[]; error?: { index: number; reasonKey: string } }) {
  const [value, setValue] = React.useState(initial);
  return <ExpectationFields value={value} onChange={setValue} error={error} />;
}

describe("ExpectationFields", () => {
  it("AC-06: edits to the file and the lines reach onChange as the typed values", () => {
    const onChange = vi.fn();
    renderWithProviders(<ExpectationFields value={[one()]} onChange={onChange} />);
    fireEvent.change(screen.getByLabelText("File"), { target: { value: "src/b.ts" } });
    expect(onChange).toHaveBeenLastCalledWith([one({ file: "src/b.ts" })]);
    fireEvent.change(screen.getByLabelText("Start line"), { target: { value: "5" } });
    expect(onChange).toHaveBeenLastCalledWith([one({ start_line: 5 })]);
    fireEvent.change(screen.getByLabelText("End line"), { target: { value: "9" } });
    expect(onChange).toHaveBeenLastCalledWith([one({ end_line: 9 })]);
  });

  it("AC-06: Whole file clears both lines and disables the inputs; unchecking gives line 1", () => {
    renderWithProviders(<Harness initial={[one()]} />);
    fireEvent.click(screen.getByRole("checkbox", { name: "Whole file" }));
    expect(screen.getByLabelText("Start line")).toBeDisabled();
    expect(screen.getByLabelText("Start line")).toHaveValue(null);
    fireEvent.click(screen.getByRole("checkbox", { name: "Whole file" }));
    expect(screen.getByLabelText("Start line")).toHaveValue(1);
    expect(screen.getByLabelText("End line")).toHaveValue(1);
  });

  it("AC-06: severity, category and title are shown as text, not as inputs", () => {
    renderWithProviders(<ExpectationFields value={[one()]} onChange={() => {}} />);
    expect(screen.getByText("warning")).toBeInTheDocument();
    expect(screen.getByText("Null deref")).toBeInTheDocument();
    expect(screen.getAllByRole("textbox")).toHaveLength(1);
  });

  it("AC-18: Remove is disabled at 1 expectation and Add at 10", () => {
    const { unmount } = renderWithProviders(<Harness initial={[one()]} />);
    expect(screen.getByRole("button", { name: "Remove expectation 1" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Add expectation" })).toBeEnabled();
    fireEvent.click(screen.getByRole("button", { name: "Add expectation" }));
    expect(screen.getAllByRole("group")).toHaveLength(2);
    expect(screen.getByRole("button", { name: "Remove expectation 1" })).toBeEnabled();
    unmount();

    const ten = Array.from({ length: 10 }, (_, i) => one({ start_line: i + 1, end_line: i + 1 }));
    renderWithProviders(<Harness initial={ten} />);
    expect(screen.getByRole("button", { name: "Add expectation" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Remove expectation 10" }));
    expect(screen.getAllByRole("group")).toHaveLength(9);
    expect(screen.getByRole("button", { name: "Add expectation" })).toBeEnabled();
  });

  it("AC-19: the server error is shown inside the expectation it names, and no other", () => {
    renderWithProviders(
      <Harness initial={[one(), one({ file: "src/b.ts" })]} error={{ index: 1, reasonKey: "expectationReasons.unknown_file" }} />,
    );
    const second = screen.getAllByRole("group")[1]!;
    expect(second).toHaveTextContent("This file is not in the diff.");
    expect(screen.getAllByRole("group")[0]).not.toHaveTextContent("This file is not in the diff.");
  });

  it("AC-17: readOnly shows the file, the lines and the descriptive fields as text", () => {
    renderWithProviders(<ExpectationFields value={[one(), one({ start_line: null, end_line: null })]} readOnly />);
    expect(screen.queryAllByRole("textbox")).toHaveLength(0);
    expect(screen.getByText("Start line 2 · End line 3")).toBeInTheDocument();
    expect(screen.getByText("Whole file")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Add expectation" })).toBeNull();
  });
});
