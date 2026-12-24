import React from "react";
import { describe, it, expect, afterEach, vi } from "vitest";
import { screen, cleanup, fireEvent, act } from "@testing-library/react";
import { renderWithProviders } from "@/test/render";
import { conflict } from "@/test/multi-agent-fixtures";
import { DisagreeBlock } from "./DisagreeBlock";

afterEach(cleanup);

type Props = React.ComponentProps<typeof DisagreeBlock>;

/** Renders the block and returns `update`, which re-renders it with new props inside the providers. */
function mount(initial: Props) {
  let set!: (p: Props) => void;
  function Host() {
    const [props, setProps] = React.useState(initial);
    set = setProps;
    return <DisagreeBlock {...props} />;
  }
  renderWithProviders(<Host />);
  return { update: (p: Props) => act(() => set(p)) };
}

const AGREE = conflict({ title: "Agreed row", is_conflict: false });
const SPLIT = conflict({
  title: "Split row",
  line: 30,
  end_line: 30,
  is_conflict: true,
  takes: [
    { agent_id: "a1", persona: "Security", verdict: "CRITICAL", note: "" },
    { agent_id: "a2", persona: "Style", verdict: "ignored", note: "" },
    { agent_id: "a3", persona: "Perf", verdict: "failed", note: "" },
    { agent_id: "a4", persona: "Docs", verdict: "cancelled", note: "" },
  ],
});

describe("DisagreeBlock", () => {
  it("AC-23: the toggle filters to conflict rows and both empty texts appear", () => {
    const onChange = vi.fn();
    const { update } = mount({ conflicts: [AGREE, SPLIT], onlyConflicts: false, onOnlyConflictsChange: onChange });
    // Both rows are listed, each take with its wording.
    expect(screen.getByText("Agreed row")).toBeInTheDocument();
    expect(screen.getByText("Split row")).toBeInTheDocument();
    expect(screen.getByText("did not flag")).toBeInTheDocument();
    expect(screen.getByText("Failed")).toBeInTheDocument();
    expect(screen.getByText("Cancelled")).toBeInTheDocument();
    expect(screen.getByText("src/a.ts:30")).toBeInTheDocument();
    // The switch asks the parent for the filter.
    fireEvent.click(screen.getByRole("switch", { name: "Show only conflicts" }));
    expect(onChange).toHaveBeenCalledWith(true);
    // Filter on: only the conflict row stays.
    update({ conflicts: [AGREE, SPLIT], onlyConflicts: true, onOnlyConflictsChange: onChange });
    expect(screen.queryByText("Agreed row")).toBeNull();
    expect(screen.getByText("Split row")).toBeInTheDocument();
    // Filter on and no conflict among the rows: "No conflicts in this run".
    update({ conflicts: [AGREE], onlyConflicts: true, onOnlyConflictsChange: onChange });
    expect(screen.getByText("No conflicts in this run")).toBeInTheDocument();
    // No rows at all: "No overlapping findings", filter or not.
    update({ conflicts: [], onlyConflicts: true, onOnlyConflictsChange: onChange });
    expect(screen.getByText("No overlapping findings")).toBeInTheDocument();
  });

  it("C1: a single agent with findings shows rows that are no conflicts; with no rows it says no overlap", () => {
    const solo = conflict({ title: "Solo row", takes: [{ agent_id: "a1", persona: "Security", verdict: "WARNING", note: "" }] });
    const { update } = mount({ conflicts: [solo], onlyConflicts: false, onOnlyConflictsChange: () => {} });
    // The row and its one take are shown; it is not marked as a conflict.
    expect(screen.getByText("Solo row")).toBeInTheDocument();
    expect(screen.queryByText("Conflict")).toBeNull();
    expect(screen.queryByText("No overlapping findings")).toBeNull();
    // A single agent without findings has no rows.
    update({ conflicts: [], onlyConflicts: false, onOnlyConflictsChange: () => {} });
    expect(screen.getByText("No overlapping findings")).toBeInTheDocument();
  });

  it("AC-24: Pending turns into the final take when the re-read data arrives, no reload", () => {
    const pending = conflict({
      title: "Live row",
      takes: [
        { agent_id: "a1", persona: "Security", verdict: "WARNING", note: "" },
        { agent_id: "a2", persona: "Style", verdict: "pending", note: "" },
      ],
    });
    const settled = conflict({
      title: "Live row",
      is_conflict: true,
      takes: [
        { agent_id: "a1", persona: "Security", verdict: "WARNING", note: "" },
        { agent_id: "a2", persona: "Style", verdict: "ignored", note: "" },
      ],
    });
    const { update } = mount({ conflicts: [pending], onlyConflicts: false, onOnlyConflictsChange: () => {} });
    // While the agent runs: Pending, not "did not flag", and no conflict mark.
    expect(screen.getByText("Pending")).toBeInTheDocument();
    expect(screen.queryByText("did not flag")).toBeNull();
    expect(screen.queryByText("Conflict")).toBeNull();
    // The next read carries the final take.
    update({ conflicts: [settled], onlyConflicts: false, onOnlyConflictsChange: () => {} });
    expect(screen.queryByText("Pending")).toBeNull();
    expect(screen.getByText("did not flag")).toBeInTheDocument();
    expect(screen.getByText("Conflict")).toBeInTheDocument();
  });

  it("AC-60: a hostile row title and persona are rendered as text", () => {
    const hostile = '<img src=x onerror="alert(1)">';
    const row = conflict({ title: hostile, takes: [{ agent_id: null, persona: hostile, verdict: "WARNING", note: "" }] });
    const { container } = renderWithProviders(
      <DisagreeBlock conflicts={[row]} onlyConflicts={false} onOnlyConflictsChange={() => {}} />,
    );
    expect(screen.getAllByText(hostile)).toHaveLength(2);
    expect(container.querySelector("img")).toBeNull();
  });
});
