import type { CSSProperties } from "react";

export const s = {
  body: { display: "flex", flexDirection: "column", gap: 16 } satisfies CSSProperties,
  grid: { display: "grid", gridTemplateColumns: "max-content minmax(0, 1fr)", gap: "8px 16px", margin: 0 } satisfies CSSProperties,
  dt: { color: "var(--text-muted)", fontSize: 12.5 } satisfies CSSProperties,
  dd: { margin: 0, fontSize: 13, wordBreak: "break-word" } satisfies CSSProperties,
  inline: { display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" } satisfies CSSProperties,
  h3: { fontSize: 14, fontWeight: 700, margin: 0 } satisfies CSSProperties,
  list: { display: "flex", flexDirection: "column", gap: 8, margin: 0, padding: 0, listStyle: "none" } satisfies CSSProperties,
  finding: {
    display: "flex",
    flexDirection: "column",
    gap: 4,
    padding: "8px 12px",
    borderRadius: 8,
    background: "var(--bg-elevated)",
  } satisfies CSSProperties,
  location: { fontSize: 12, color: "var(--text-muted)", wordBreak: "break-all" } satisfies CSSProperties,
  error: { color: "var(--crit)", whiteSpace: "pre-wrap", wordBreak: "break-word" } satisfies CSSProperties,
  link: { color: "var(--accent)", textDecoration: "underline" } satisfies CSSProperties,
} as const;
