import { describe, it, expect } from "vitest";
import { isMultiRun, runButtonState } from "./helpers";

describe("runButtonState", () => {
  it("AC-26: nothing selected → disabled 'select agents'", () => {
    expect(runButtonState(0, null)).toEqual({ kind: "select", disabled: true });
  });

  it("AC-26: one selected → 'Run <name>'", () => {
    expect(runButtonState(1, "Security")).toEqual({ kind: "single", disabled: false, name: "Security" });
  });

  it("AC-26: three selected → multi-agent label with the count", () => {
    expect(runButtonState(3, "Security")).toEqual({ kind: "multi", disabled: false, count: 3 });
  });

  it("AC-30: 8 is allowed, 9 is disabled as over the limit", () => {
    expect(runButtonState(8, "x").disabled).toBe(false);
    expect(runButtonState(9, "x")).toEqual({ kind: "overLimit", disabled: true, count: 9 });
  });
});

describe("isMultiRun", () => {
  it("AC-28: one agent is a single-agent run, two or more a multi-agent run", () => {
    expect(isMultiRun(1)).toBe(false);
    expect(isMultiRun(2)).toBe(true);
  });
});
