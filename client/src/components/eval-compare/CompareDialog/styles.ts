import type { CSSProperties } from "react";

export const s = {
  body: { padding: "16px 24px", display: "flex", flexDirection: "column", gap: 18, overflow: "auto" } satisfies CSSProperties,
  section: { display: "flex", flexDirection: "column", gap: 8 } satisfies CSSProperties,
  heading: { margin: 0, fontSize: 13, fontWeight: 600, color: "var(--text-primary)" } satisfies CSSProperties,
  text: { margin: 0, fontSize: 13, color: "var(--text-secondary)", lineHeight: 1.45 } satisfies CSSProperties,
  warnings: { margin: 0, padding: 0, listStyle: "none", display: "flex", flexDirection: "column", gap: 6 } satisfies CSSProperties,
  warning: {
    padding: "8px 12px",
    fontSize: 13,
    lineHeight: 1.45,
    color: "var(--text-primary)",
    border: "1px solid var(--warn, var(--border-strong))",
    borderRadius: 8,
    background: "var(--bg-surface)",
  } satisfies CSSProperties,
  table: { width: "100%", borderCollapse: "collapse", fontSize: 13 } satisfies CSSProperties,
  th: { textAlign: "left", padding: "6px 8px", fontWeight: 600, color: "var(--text-secondary)", borderBottom: "1px solid var(--border)" } satisfies CSSProperties,
  td: { padding: "6px 8px", borderBottom: "1px solid var(--border)", color: "var(--text-primary)" } satisfies CSSProperties,
  num: { fontVariantNumeric: "tabular-nums" } satisfies CSSProperties,
  reason: { display: "block", fontSize: 12, color: "var(--text-secondary)" } satisfies CSSProperties,
  totals: { display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 } satisfies CSSProperties,
  block: { border: "1px solid var(--border)", borderRadius: 8, padding: "10px 12px", display: "flex", flexDirection: "column", gap: 6 } satisfies CSSProperties,
  list: { margin: 0, display: "grid", gridTemplateColumns: "auto 1fr", columnGap: 12, rowGap: 2, fontSize: 13 } satisfies CSSProperties,
  term: { color: "var(--text-secondary)" } satisfies CSSProperties,
  def: { margin: 0, color: "var(--text-primary)", fontVariantNumeric: "tabular-nums" } satisfies CSSProperties,
  changes: { margin: 0, paddingLeft: 18, fontSize: 13, color: "var(--text-primary)", lineHeight: 1.5 } satisfies CSSProperties,
  promote: { display: "flex", flexDirection: "column", alignItems: "flex-start", gap: 4, marginTop: 6 } satisfies CSSProperties,
  /* The look of a disabled `Button` (opacity .6, not-allowed), for a button that stays focusable. */
  promoteOff: { opacity: 0.6, cursor: "not-allowed" } satisfies CSSProperties,
  done: { padding: "8px 12px", fontSize: 13, color: "var(--text-primary)", border: "1px solid var(--ok, var(--border-strong))", borderRadius: 8, background: "var(--bg-surface)" } satisfies CSSProperties,
  footer: { display: "flex", justifyContent: "flex-end" } satisfies CSSProperties,
};
