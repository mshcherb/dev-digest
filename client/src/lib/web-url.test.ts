import { describe, it, expect } from "vitest";
import { isWebUrl } from "./web-url";

describe("isWebUrl", () => {
  it("AC-62: only http(s) links are opened", () => {
    expect(isWebUrl("https://github.com/a/b/pull/1")).toBe(true);
    expect(isWebUrl("javascript:alert(1)")).toBe(false);
    expect(isWebUrl(null)).toBe(false);
  });
});
