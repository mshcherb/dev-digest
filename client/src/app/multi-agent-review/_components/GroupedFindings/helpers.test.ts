import { describe, it, expect } from "vitest";
import { column, finding, group } from "@/test/multi-agent-fixtures";
import { agentNames, membersOf, multiAgentGroups } from "./helpers";

describe("GroupedFindings helpers", () => {
  it("AC-50: keeps only groups whose members come from 2 or more distinct runs", () => {
    const two = group("g-1", ["f1", "f2"], [{ runId: "r1", name: "A" }, { runId: "r2", name: "B" }]);
    // The same run twice is one agent, not a group of agents.
    const same = group("g-2", ["f3", "f4"], [{ runId: "r1", name: "A" }, { runId: "r1", name: "A" }]);
    const single = group("g-3", ["f5"], [{ runId: "r1", name: "A" }]);
    expect(multiAgentGroups([two, same, single]).map((g) => g.id)).toEqual(["g-1"]);
    // Names are listed once each.
    expect(agentNames(same)).toEqual(["A"]);
  });

  it("AC-50: members are the stored findings in member order; an id that is gone is skipped", () => {
    const columns = [
      column("r1", "A", { findings: [finding("f1", { title: "one" })] }),
      column("r2", "B", { findings: [finding("f2", { title: "two" })] }),
    ];
    const g = group("g-1", ["f2", "missing", "f1"], [{ runId: "r1", name: "A" }, { runId: "r2", name: "B" }]);
    expect(membersOf(g, columns).map((f) => f.title)).toEqual(["two", "one"]);
  });
});
