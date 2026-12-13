import type { CSSProperties } from "react";

export const s = {
  wrap: {
    borderWidth: 1,
    borderStyle: "solid",
    borderColor: "var(--border)",
    borderRadius: 8,
    background: "var(--bg-surface)",
    padding: "10px 14px",
    fontSize: 13,
    color: "var(--text-secondary)",
  } satisfies CSSProperties,
  heading: {
    margin: "0 0 6px",
    fontSize: 12,
    fontWeight: 700,
    textTransform: "uppercase",
    letterSpacing: "0.05em",
    color: "var(--text-muted)",
  } satisfies CSSProperties,
  list: { margin: 0, paddingLeft: 18, display: "flex", flexDirection: "column", gap: 3 } satisfies CSSProperties,
  item: { overflowWrap: "anywhere" } satisfies CSSProperties,
} as const;
