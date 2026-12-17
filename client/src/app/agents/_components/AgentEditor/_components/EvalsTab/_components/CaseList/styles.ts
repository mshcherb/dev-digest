import type { CSSProperties } from "react";

export const s = {
  list: { listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column", gap: 6 } satisfies CSSProperties,
  row: {
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    gap: 10,
    padding: "8px 10px",
    border: "1px solid var(--border)",
    borderRadius: 8,
    background: "var(--bg-surface)",
  } satisfies CSSProperties,
  main: { flex: "1 1 220px", minWidth: 0, display: "flex", flexDirection: "column", gap: 2 } satisfies CSSProperties,
  name: { fontSize: 13, fontWeight: 600, overflowWrap: "anywhere" } satisfies CSSProperties,
  meta: { fontSize: 12, color: "var(--text-secondary)", display: "flex", flexWrap: "wrap", gap: 8 } satisfies CSSProperties,
  result: { display: "inline-flex", alignItems: "center", gap: 5 } satisfies CSSProperties,
  badge: {
    fontSize: 11,
    fontWeight: 600,
    padding: "1px 6px",
    borderRadius: 4,
    border: "1px solid var(--border)",
    color: "var(--text-secondary)",
  } satisfies CSSProperties,
  actions: { display: "flex", gap: 6, flexShrink: 0, marginLeft: "auto" } satisfies CSSProperties,
  error: { flexBasis: "100%", fontSize: 12.5, color: "var(--crit)" } satisfies CSSProperties,
} as const;
