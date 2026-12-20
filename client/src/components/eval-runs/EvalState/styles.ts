import type { CSSProperties } from "react";

export const s = {
  box: {
    display: "flex",
    flexDirection: "column",
    alignItems: "flex-start",
    gap: 8,
    padding: "20px 24px",
    borderWidth: 1,
    borderStyle: "dashed",
    borderColor: "var(--border-strong)",
    borderRadius: 10,
    background: "var(--bg-surface)",
  } satisfies CSSProperties,
  message: { fontSize: 14, color: "var(--text-primary)", lineHeight: 1.45 } satisfies CSSProperties,
  next: { fontSize: 13, color: "var(--text-secondary)", lineHeight: 1.45 } satisfies CSSProperties,
  error: { fontSize: 14, color: "var(--crit)", lineHeight: 1.45 } satisfies CSSProperties,
};
