import type { CSSProperties } from "react";

export const s = {
  list: { listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column", gap: 8 } satisfies CSSProperties,
  item: { minWidth: 0 } satisfies CSSProperties,
  entry: {
    display: "flex",
    flexDirection: "column",
    gap: 6,
    minWidth: 0,
    padding: "12px 14px",
    borderWidth: 1,
    borderStyle: "solid",
    borderColor: "var(--border)",
    borderRadius: 10,
    background: "var(--bg-elevated)",
    color: "var(--text-primary)",
    textDecoration: "none",
  } satisfies CSSProperties,
  top: { display: "flex", alignItems: "baseline", gap: 10, flexWrap: "wrap", minWidth: 0 } satisfies CSSProperties,
  name: { fontSize: 14, fontWeight: 700, overflowWrap: "anywhere", minWidth: 0 } satisfies CSSProperties,
  model: { fontSize: 12, color: "var(--text-muted)", overflowWrap: "anywhere", minWidth: 0 } satisfies CSSProperties,
  line: { fontSize: 12.5, color: "var(--text-secondary)", overflowWrap: "anywhere" } satisfies CSSProperties,
  figures: { display: "flex", flexWrap: "wrap", gap: "4px 16px" } satisfies CSSProperties,
  figure: { fontSize: 13 } satisfies CSSProperties,
  figureLabel: { color: "var(--text-muted)" } satisfies CSSProperties,
  figureValue: { fontWeight: 600, fontVariantNumeric: "tabular-nums" } satisfies CSSProperties,
  newer: { display: "inline-flex", alignItems: "center", gap: 6, flexWrap: "wrap", fontSize: 12.5, color: "var(--text-secondary)" } satisfies CSSProperties,
};
