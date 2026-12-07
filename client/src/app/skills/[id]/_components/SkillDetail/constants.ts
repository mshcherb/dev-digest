export const SKILL_TABS = ["config", "preview", "context", "evals", "stats", "versions"] as const;
export type SkillTab = (typeof SKILL_TABS)[number];
