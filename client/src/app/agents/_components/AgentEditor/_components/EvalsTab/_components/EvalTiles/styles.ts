import type { CSSProperties } from "react";

export const s = {
  wrap: { display: "flex", flexDirection: "column", gap: 10 } satisfies CSSProperties,
  head: { display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" } satisfies CSSProperties,
  h2: { fontSize: 16, fontWeight: 700, margin: 0 } satisfies CSSProperties,
  spacer: { flex: 1 } satisfies CSSProperties,
  link: { fontSize: 13, color: "var(--accent-text)", textDecoration: "underline" } satisfies CSSProperties,
  tiles: { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))", gap: 10 } satisfies CSSProperties,
  muted: { fontSize: 12.5, color: "var(--text-muted)", margin: 0 } satisfies CSSProperties,
  note: { fontSize: 13, color: "var(--text-secondary)", margin: 0, lineHeight: 1.45 } satisfies CSSProperties,
};
