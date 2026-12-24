import type { CSSProperties } from "react";

export const s = {
  root: { display: "flex", flexDirection: "column", gap: 16 } satisfies CSSProperties,
  summary: {
    display: "flex",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 16,
    padding: 14,
    borderRadius: 8,
    borderWidth: 1,
    borderStyle: "solid",
    borderColor: "var(--border)",
    background: "var(--bg-secondary, var(--bg-primary))",
  } satisfies CSSProperties,
  summaryText: { display: "flex", flexDirection: "column", gap: 4, flex: 1, minWidth: 200, fontSize: 13 } satisfies CSSProperties,
  verdict: { fontWeight: 600 } satisfies CSSProperties,
  meta: { display: "flex", alignItems: "center", gap: 10, fontSize: 12, color: "var(--text-secondary)" } satisfies CSSProperties,
  error: { fontSize: 12, color: "var(--crit)", overflowWrap: "anywhere" } satisfies CSSProperties,
  list: { display: "flex", flexDirection: "column", gap: 8 } satisfies CSSProperties,
  empty: { fontSize: 13, color: "var(--text-secondary)" } satisfies CSSProperties,
} satisfies Record<string, CSSProperties>;
