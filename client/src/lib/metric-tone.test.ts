import { describe, it, expect } from "vitest";
import { metricColor, metricTone } from "./metric-tone";

describe("metricTone", () => {
  // The thresholds are inclusive at the lower edge: 0.8 is already green, 0.6 already amber.
  it.each([
    [1, "good"],
    [0.8, "good"],
    [0.79, "ok"],
    [0.6, "ok"],
    [0.59, "poor"],
    [0, "poor"],
  ] as const)("a ratio of %s is %s", (ratio, tone) => {
    expect(metricTone(ratio)).toBe(tone);
  });

  // An unknown value must never look like a bad one (AC-43: n/a is not 0).
  it.each([[null], [undefined], [Number.NaN], [Number.POSITIVE_INFINITY]])("%s has no tone", (ratio) => {
    expect(metricTone(ratio)).toBe("none");
  });
});

describe("metricColor", () => {
  it("maps each tone to a theme variable, never a literal colour", () => {
    for (const tone of ["good", "ok", "poor", "none"] as const) {
      expect(metricColor(tone)).toMatch(/^var\(--[a-z-]+\)$/);
    }
    expect(new Set(["good", "ok", "poor"].map((t) => metricColor(t as "good")))).toHaveProperty("size", 3);
  });
});
