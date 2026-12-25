import { describe, it, expect } from "vitest";
import { NAV } from "@devdigest/ui";
import { activeKeyFor } from "./helpers";

describe("Eval Dashboard in the sidebar", () => {
  it("AC-71: the Skills Lab group has an Eval Dashboard item that opens /eval", () => {
    const group = NAV.find((g) => g.section === "SKILLS LAB");
    expect(group?.items).toContainEqual(
      expect.objectContaining({ key: "eval", label: "Eval Dashboard", icon: "FlaskConical", href: "/eval" }),
    );
  });

  it("AC-71: the item is active on the dashboard and on a run page", () => {
    // Both /eval and /eval/runs/<id> map to the nav key "eval".
    expect(activeKeyFor("/eval")).toBe("eval");
    expect(activeKeyFor("/eval/runs/run1")).toBe("eval");
  });
});

describe("CI Runs in the sidebar", () => {
  it("AC-52: the item is active on /ci-runs and not on other routes", () => {
    expect(activeKeyFor("/ci-runs")).toBe("ci-runs");
    expect(activeKeyFor("/agents")).toBe("agents");
  });
});
