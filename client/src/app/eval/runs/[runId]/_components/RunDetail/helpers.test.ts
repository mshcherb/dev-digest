import { describe, it, expect } from "vitest";
import { formatRunDuration, hasPartialCoverage } from "./helpers";

describe("formatRunDuration", () => {
  it("writes milliseconds, seconds and minutes", () => {
    // Under a second keeps the unit exact; 1500 ms is 1.5 s; 125 s is 2m 05s.
    expect(formatRunDuration(30)).toBe("30 ms");
    expect(formatRunDuration(1500)).toBe("1.5 s");
    expect(formatRunDuration(2000)).toBe("2 s");
    expect(formatRunDuration(125_000)).toBe("2m 05s");
  });
  it("shows a dash while the run has no duration", () => {
    // A running run has no duration yet: never "0 ms".
    expect(formatRunDuration(null)).toBe("—");
  });
});

describe("AC-48: hasPartialCoverage", () => {
  it("is true only when fewer cases were scored than the run has", () => {
    // 2 of 3 is partial; 3 of 3 and 0 of 0 are not.
    expect(hasPartialCoverage(2, 3)).toBe(true);
    expect(hasPartialCoverage(3, 3)).toBe(false);
    expect(hasPartialCoverage(0, 0)).toBe(false);
  });
});
