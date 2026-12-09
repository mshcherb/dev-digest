import type { CSSProperties } from "react";

export const s = {
  wrap: { display: "flex", flexDirection: "column", alignItems: "flex-start", gap: 10, maxWidth: 420 } satisfies CSSProperties,
  text: { fontSize: 13.5, color: "var(--text-secondary)" } satisfies CSSProperties,
  select: {
    padding: "6px 10px",
    borderRadius: 7,
    borderWidth: 1,
    borderStyle: "solid",
    borderColor: "var(--border)",
    background: "var(--bg-surface)",
    color: "var(--text-primary)",
    fontSize: 13,
  } satisfies CSSProperties,
} as const;
