import type { CSSProperties } from "react";

export const s = {
  page: { display: "flex", flexDirection: "column", gap: 22, maxWidth: 950, minWidth: 0 } satisfies CSSProperties,
  section: { display: "flex", flexDirection: "column", gap: 10, minWidth: 0 } satisfies CSSProperties,
  back: { fontSize: 13, color: "var(--accent-text)", textDecoration: "underline", alignSelf: "flex-start" } satisfies CSSProperties,
  h2: { fontSize: 16, fontWeight: 700, margin: 0 } satisfies CSSProperties,
  title: { overflowWrap: "anywhere" } satisfies CSSProperties,
  model: { marginLeft: 10, fontSize: 13, fontWeight: 400, color: "var(--text-muted)", overflowWrap: "anywhere" } satisfies CSSProperties,
  actions: { display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" } satisfies CSSProperties,
  hint: { fontSize: 12.5, color: "var(--text-muted)" } satisfies CSSProperties,
  muted: { fontSize: 12.5, color: "var(--text-muted)", margin: 0 } satisfies CSSProperties,
  message: { fontSize: 14, color: "var(--text-primary)", margin: 0 } satisfies CSSProperties,
};
