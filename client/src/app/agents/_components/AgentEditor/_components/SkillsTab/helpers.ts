import type { SkillListItem } from "@devdigest/shared";

/** Linked skills in prompt order, then the others in list order. Unknown linked ids are skipped. */
export function orderSkills(skills: SkillListItem[], linkedIds: string[]) {
  const byId = new Map(skills.map((sk) => [sk.id, sk]));
  const linked = linkedIds.flatMap((id) => byId.get(id) ?? []);
  const linkedSet = new Set(linkedIds);
  return { linked, others: skills.filter((sk) => !linkedSet.has(sk.id)) };
}
