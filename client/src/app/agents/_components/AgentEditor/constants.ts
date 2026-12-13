/** Editor tabs; `labelKey` resolves under the `agents` namespace. Later milestones add Evals / Stats / CI. */
export const TABS = [
  { key: "config", labelKey: "editor.tabs.config" },
  { key: "skills", labelKey: "editor.tabs.skills" },
  { key: "context", labelKey: "editor.tabs.context" },
] as const;

export type TabKey = (typeof TABS)[number]["key"];
