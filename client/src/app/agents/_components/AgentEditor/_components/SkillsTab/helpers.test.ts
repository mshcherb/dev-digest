import { describe, it, expect } from "vitest";
import { makeSkillItem } from "@/test/skill-fixtures";
import { orderSkills } from "./helpers";

describe("orderSkills", () => {
  it("puts linked skills first in link order and skips unknown ids", () => {
    const skills = [makeSkillItem({ id: "a" }), makeSkillItem({ id: "b" }), makeSkillItem({ id: "c" })];
    const { linked, others } = orderSkills(skills, ["c", "zz", "a"]);
    expect(linked.map((x) => x.id)).toEqual(["c", "a"]);
    expect(others.map((x) => x.id)).toEqual(["b"]);
  });
});
