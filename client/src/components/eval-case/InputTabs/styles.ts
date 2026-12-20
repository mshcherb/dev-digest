import type { CSSProperties } from "react";

export const s = {
  wrap: {
    display: "flex",
    flexDirection: "column",
    gap: 8,
    minWidth: 0,
  } satisfies CSSProperties,
  heading: {
    fontSize: 12,
    fontWeight: 700,
    letterSpacing: 0.4,
    textTransform: "uppercase",
    color: "var(--text-muted)",
  } satisfies CSSProperties,
  list: {
    display: "flex",
    gap: 2,
    borderBottom: "1px solid var(--border)",
  } satisfies CSSProperties,
  tab(on: boolean): CSSProperties {
    return {
      padding: "8px 14px",
      border: "none",
      background: "transparent",
      borderBottom: "2px solid " + (on ? "var(--accent)" : "transparent"),
      marginBottom: -1,
      cursor: "pointer",
      fontSize: 13,
      fontWeight: on ? 600 : 500,
      color: on ? "var(--text-primary)" : "var(--text-secondary)",
    };
  },
  panel: {
    display: "flex",
    flexDirection: "column",
    gap: 12,
    minWidth: 0,
  } satisfies CSSProperties,
} as const;
