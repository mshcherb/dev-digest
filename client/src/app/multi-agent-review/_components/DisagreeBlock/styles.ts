import type { CSSProperties } from "react";

export const s = {
  root: { display: "flex", flexDirection: "column", gap: 10 } satisfies CSSProperties,
  head: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap" } satisfies CSSProperties,
  title: { fontSize: 15, fontWeight: 600 } satisfies CSSProperties,
  toggle: { display: "inline-flex", alignItems: "center", gap: 8, fontSize: 13 } satisfies CSSProperties,
  empty: { fontSize: 13, color: "var(--text-secondary)" } satisfies CSSProperties,
  row: {
    display: "flex",
    flexDirection: "column",
    gap: 6,
    padding: 12,
    borderRadius: 8,
    borderWidth: 1,
    borderStyle: "solid",
    borderColor: "var(--border)",
    background: "var(--bg-secondary, var(--bg-primary))",
  } satisfies CSSProperties,
  rowConflict: { borderColor: "var(--warn)" } satisfies CSSProperties,
  rowHead: { display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" } satisfies CSSProperties,
  rowTitle: { fontSize: 14, fontWeight: 600, overflowWrap: "anywhere" } satisfies CSSProperties,
  location: { fontSize: 12, color: "var(--text-muted)", overflowWrap: "anywhere" } satisfies CSSProperties,
  takes: { display: "flex", flexWrap: "wrap", gap: 10, margin: 0, padding: 0, listStyle: "none" } satisfies CSSProperties,
  take: { display: "inline-flex", alignItems: "center", gap: 6, fontSize: 13 } satisfies CSSProperties,
  persona: { fontWeight: 600, overflowWrap: "anywhere" } satisfies CSSProperties,
  verdictMuted: { color: "var(--text-secondary)" } satisfies CSSProperties,
} satisfies Record<string, CSSProperties>;
