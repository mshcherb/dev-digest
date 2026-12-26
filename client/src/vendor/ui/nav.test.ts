import { describe, it, expect } from "vitest";
import { NAV, resolveHref } from "./nav";
import shell from "../../../messages/en/shell.json";

describe("NAV", () => {
  it("AC-52: AUTOMATION group has CI Runs linking to /ci-runs", () => {
    const group = NAV.find((g) => g.section === "AUTOMATION");
    expect(group?.items).toEqual([expect.objectContaining({ key: "ci-runs", label: "CI Runs", href: "/ci-runs" })]);
    expect(resolveHref("/ci-runs", "r1")).toBe("/ci-runs");
  });

  it("AC-52: the label of the item exists in the UI messages", () => {
    expect(shell.nav["ci-runs"]).toBe("CI Runs");
  });
});
