import type { CSSProperties } from "react";

export const s = {
  stack: { display: "flex", flexDirection: "column", gap: 16 } satisfies CSSProperties,
  toolbar: { display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" } satisfies CSSProperties,
  muted: { fontSize: 12.5, color: "var(--text-muted)" } satisfies CSSProperties,
  notices: { display: "flex", flexDirection: "column", gap: 6 } satisfies CSSProperties,
  notice: {
    padding: "8px 12px",
    borderRadius: 8,
    fontSize: 13,
    color: "var(--warn)",
    background: "var(--bg-elevated)",
    borderWidth: 1,
    borderStyle: "solid",
    borderColor: "var(--warn)",
    wordBreak: "break-word",
  } satisfies CSSProperties,
  loading: { display: "flex", flexDirection: "column", gap: 10 } satisfies CSSProperties,
} as const;
