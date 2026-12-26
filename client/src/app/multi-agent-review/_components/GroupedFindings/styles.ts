import type { CSSProperties } from "react";

export const s = {
  root: { display: "flex", flexDirection: "column", gap: 10 } satisfies CSSProperties,
  title: { fontSize: 15, fontWeight: 600 } satisfies CSSProperties,
  empty: { fontSize: 13, color: "var(--text-secondary)" } satisfies CSSProperties,
  group: {
    display: "flex",
    flexDirection: "column",
    gap: 8,
    padding: 12,
    borderRadius: 8,
    borderWidth: 1,
    borderStyle: "solid",
    borderColor: "var(--border)",
    background: "var(--bg-secondary, var(--bg-primary))",
  } satisfies CSSProperties,
  head: { display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" } satisfies CSSProperties,
  groupTitle: { fontSize: 14, fontWeight: 600, overflowWrap: "anywhere" } satisfies CSSProperties,
  meta: { fontSize: 12, color: "var(--text-secondary)", overflowWrap: "anywhere" } satisfies CSSProperties,
  members: { display: "flex", flexDirection: "column", gap: 10, margin: 0, padding: 0, listStyle: "none" } satisfies CSSProperties,
  member: { display: "flex", flexDirection: "column", gap: 4, fontSize: 13, paddingLeft: 10, borderLeftWidth: 2, borderLeftStyle: "solid", borderLeftColor: "var(--border)" } satisfies CSSProperties,
  memberHead: { display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" } satisfies CSSProperties,
  agent: { fontSize: 12, color: "var(--text-muted)" } satisfies CSSProperties,
} satisfies Record<string, CSSProperties>;
