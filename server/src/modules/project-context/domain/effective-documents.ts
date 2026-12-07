export interface SkillPaths {
  skillId: string;
  skillName: string;
  paths: readonly string[];
}

export interface EffectiveDocument {
  path: string;
  /** `null` for the agent's own attachment, else the first skill that brings it. */
  origin: { skillId: string; skillName: string } | null;
}

/**
 * Effective documents of an agent (AC-18): its own paths in order, then each
 * linked and enabled skill's paths in skill order. Each path appears once, the
 * first position wins and remembers where it came from.
 */
export function mergeEffective(
  own: readonly string[],
  skillsInOrder: readonly SkillPaths[],
): EffectiveDocument[] {
  const seen = new Set<string>();
  const out: EffectiveDocument[] = [];
  for (const path of own) {
    if (seen.has(path)) continue;
    seen.add(path);
    out.push({ path, origin: null });
  }
  for (const skill of skillsInOrder) {
    for (const path of skill.paths) {
      if (seen.has(path)) continue;
      seen.add(path);
      out.push({ path, origin: { skillId: skill.skillId, skillName: skill.skillName } });
    }
  }
  return out;
}
