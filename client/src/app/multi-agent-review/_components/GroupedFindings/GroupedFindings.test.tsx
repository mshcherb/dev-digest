import React from "react";
import { describe, it, expect, afterEach, vi } from "vitest";
import { screen, cleanup, fireEvent, act } from "@testing-library/react";
import { renderWithProviders } from "@/test/render";
import { column, finding, group, multiRun } from "@/test/multi-agent-fixtures";
import { GroupedFindings } from "./GroupedFindings";

afterEach(cleanup);

type Props = React.ComponentProps<typeof GroupedFindings>;

/** Renders the list and returns `update`, which re-renders it with new props inside the providers. */
function mount(initial: Props) {
  let set!: (p: Props) => void;
  function Host() {
    const [props, setProps] = React.useState(initial);
    set = setProps;
    return <GroupedFindings {...props} />;
  }
  renderWithProviders(<Host />);
  return { update: (p: Props) => act(() => set(p)) };
}

const RUN = multiRun({
  columns: [
    column("r1", "Security", { findings: [finding("f1", { title: "SQL injection", rationale: "Original one" }, "Security", "r1")] }),
    column("r2", "Style", { findings: [finding("f2", { title: "Unsafe query", rationale: "Original two" }, "Style", "r2")] }),
  ],
  groups: [
    group("g-f1", ["f1", "f2"], [{ runId: "r1", name: "Security" }, { runId: "r2", name: "Style" }], { title: "SQL injection" }),
    group("g-solo", ["f9"], [{ runId: "r1", name: "Security" }], { title: "Singleton" }),
  ],
});

describe("GroupedFindings", () => {
  it("AC-50: shows only groups with 2+ agents; expanding lists every original", () => {
    const onToggle = vi.fn();
    const { update } = mount({ run: RUN, expanded: new Set(), onToggle });
    // One group with its title, lines and both agent names; the singleton is not shown.
    expect(screen.getByText("Grouped findings")).toBeInTheDocument();
    expect(screen.getByText("SQL injection")).toBeInTheDocument();
    expect(screen.getByText("src/a.ts:10–12")).toBeInTheDocument();
    expect(screen.getByText("Flagged by Security, Style")).toBeInTheDocument();
    expect(screen.queryByText("Singleton")).toBeNull();
    expect(screen.queryByText("Original two")).toBeNull();
    // The toggle asks the parent to expand it.
    fireEvent.click(screen.getByRole("button", { name: "Show every agent's finding" }));
    expect(onToggle).toHaveBeenCalledWith("g-f1");
    // Expanded (state is the parent's): both members' original title, rationale and agent.
    update({ run: RUN, expanded: new Set(["g-f1"]), onToggle });
    expect(screen.getByText("Unsafe query")).toBeInTheDocument();
    expect(screen.getByText("Original one")).toBeInTheDocument();
    expect(screen.getByText("Original two")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Hide the originals" })).toBeInTheDocument();
  });

  it("AC-50: without any multi-agent group the list says so", () => {
    renderWithProviders(<GroupedFindings run={multiRun()} expanded={new Set()} onToggle={() => {}} />);
    expect(screen.getByText("No finding was flagged by more than one agent.")).toBeInTheDocument();
  });

  it("AC-60: a hostile member title and rationale are rendered as text", () => {
    const hostile = '<img src=x onerror="alert(1)">';
    const run = multiRun({
      columns: [
        column("r1", "A", { findings: [finding("f1", { title: hostile, rationale: hostile }, "A", "r1")] }),
        column("r2", "B", { findings: [finding("f2", {}, "B", "r2")] }),
      ],
      groups: [group("g1", ["f1", "f2"], [{ runId: "r1", name: "A" }, { runId: "r2", name: "B" }], { title: hostile })],
    });
    const { container } = renderWithProviders(<GroupedFindings run={run} expanded={new Set(["g1"])} onToggle={() => {}} />);
    // The markup is text everywhere it appears.
    expect(screen.getAllByText(hostile).length).toBeGreaterThan(0);
    expect(container.querySelector("img")).toBeNull();
  });
});
