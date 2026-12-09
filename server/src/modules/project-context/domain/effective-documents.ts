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

/** Agents in a stable, locale-free order: lower-cased name by code point, then id. */
export function orderAgentsByName<A extends { id: string; name: string }>(
  agents: readonly A[],
): A[] {
  const cmp = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
  return [...agents].sort(
    (a, b) => cmp(a.name.toLowerCase(), b.name.toLowerCase()) || cmp(a.id, b.id),
  );
}

/** Documents of several agents in the given agent order; each path once, the first position wins. */
export function mergeAcrossAgents(
  perAgent: readonly (readonly EffectiveDocument[])[],
): EffectiveDocument[] {
  const seen = new Set<string>();
  const out: EffectiveDocument[] = [];
  for (const docs of perAgent) {
    for (const doc of docs) {
      if (seen.has(doc.path)) continue;
      seen.add(doc.path);
      out.push(doc);
    }
  }
  return out;
}
