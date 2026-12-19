import type { CSSProperties } from "react";

export const s = {
  tile: {
    display: "flex",
    flexDirection: "column",
    gap: 4,
    minWidth: 0,
    padding: "12px 14px",
    borderWidth: 1,
    borderStyle: "solid",
    borderColor: "var(--border)",
    borderRadius: 10,
    background: "var(--bg-elevated)",
  } satisfies CSSProperties,
  valueRow: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 } satisfies CSSProperties,
  valueGroup: { display: "flex", alignItems: "baseline", gap: 6, minWidth: 0, flexWrap: "wrap" } satisfies CSSProperties,
  from: { fontSize: 13, color: "var(--text-muted)", fontVariantNumeric: "tabular-nums" } satisfies CSSProperties,
  trend: { flex: "none" } satisfies CSSProperties,
  label: { fontSize: 12, color: "var(--text-muted)" } satisfies CSSProperties,
  value: { fontSize: 22, fontWeight: 700, color: "var(--text-primary)", fontVariantNumeric: "tabular-nums" } satisfies CSSProperties,
  note: { fontSize: 12, color: "var(--text-secondary)", overflowWrap: "anywhere" } satisfies CSSProperties,
  delta: { fontSize: 12, fontWeight: 600, color: "var(--text-secondary)", fontVariantNumeric: "tabular-nums" } satisfies CSSProperties,
};
