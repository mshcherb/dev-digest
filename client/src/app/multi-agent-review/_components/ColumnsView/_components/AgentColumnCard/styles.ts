import type { CSSProperties } from "react";

export const s = {
  card: {
    display: "flex",
    flexDirection: "column",
    gap: 12,
    padding: 12,
    borderRadius: 8,
    borderWidth: 1,
    borderStyle: "solid",
    borderColor: "var(--border)",
    background: "var(--bg-secondary, var(--bg-primary))",
    minWidth: 0,
    height: "100%",
  } satisfies CSSProperties,
  header: { display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 8 } satisfies CSSProperties,
  name: { fontSize: 14, fontWeight: 600, overflowWrap: "anywhere" } satisfies CSSProperties,
  meta: { display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8, fontSize: 12, color: "var(--text-secondary)" } satisfies CSSProperties,
  error: { fontSize: 12, color: "var(--crit)", overflowWrap: "anywhere" } satisfies CSSProperties,
  list: { display: "flex", flexDirection: "column", gap: 8, margin: 0, padding: 0, listStyle: "none" } satisfies CSSProperties,
  finding: { display: "flex", flexDirection: "column", gap: 2, fontSize: 13 } satisfies CSSProperties,
  findingHead: { display: "flex", alignItems: "center", gap: 6 } satisfies CSSProperties,
  findingTitle: { overflowWrap: "anywhere" } satisfies CSSProperties,
  location: { fontSize: 11, color: "var(--text-muted)", overflowWrap: "anywhere" } satisfies CSSProperties,
  empty: { fontSize: 13, color: "var(--text-secondary)" } satisfies CSSProperties,
} satisfies Record<string, CSSProperties>;
