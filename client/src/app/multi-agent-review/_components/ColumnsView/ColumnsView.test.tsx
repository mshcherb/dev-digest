import React from "react";
import { describe, it, expect, afterEach, vi } from "vitest";
import { screen, cleanup, fireEvent } from "@testing-library/react";
import { renderWithProviders } from "@/test/render";
import { column, multiRun } from "@/test/multi-agent-fixtures";
import { ColumnsView } from "./ColumnsView";

afterEach(cleanup);

describe("ColumnsView", () => {
  it("AC-40: one column per run, at least 220 px wide, five side by side, horizontal scroll", () => {
    const columns = ["A", "B", "C", "D", "E", "F", "G"].map((n, i) => column(`run${i}`, `Agent ${n}`));
    const onViewTrace = vi.fn();
    renderWithProviders(<ColumnsView run={multiRun({ columns })} onViewTrace={onViewTrace} />);
    // Seven agents, seven columns.
    expect(screen.getAllByRole("article")).toHaveLength(7);
    // The strip scrolls sideways; each column keeps 220 px and does not shrink.
    const strip = screen.getByTestId("columns-strip");
    expect(strip.style.overflowX).toBe("auto");
    const cell = screen.getAllByRole("article")[0]!.parentElement!;
    expect(cell.style.minWidth).toBe("220px");
    expect(cell.style.flexShrink).toBe("0");
    // The width basis is a fifth of the strip minus four 12 px gaps, so five fit in view.
    expect(cell.style.flexBasis).toContain("100% - 48px");
    // "View trace" of the third column reports that run.
    fireEvent.click(screen.getAllByRole("button", { name: "View trace" })[2]!);
    expect(onViewTrace).toHaveBeenCalledWith("run2");
  });
});
