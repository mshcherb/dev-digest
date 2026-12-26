import type { CSSProperties } from "react";

/** Co-located styles for EvalCaseAction. Longhands only; colours from CSS variables. */
export const s = {
  wrap: {
    display: "inline-flex",
    alignItems: "center",
    gap: 8,
    flexWrap: "wrap",
  } satisfies CSSProperties,
  reason: {
    fontSize: 12,
    color: "var(--text-muted)",
  } satisfies CSSProperties,
  link: {
    display: "inline-flex",
    alignItems: "center",
    gap: 6,
    padding: "5px 9px",
    fontSize: 12.5,
    fontWeight: 500,
    borderRadius: 6,
    borderStyle: "solid",
    borderWidth: 1,
    borderColor: "var(--border-strong)",
    background: "var(--bg-elevated)",
    color: "var(--accent)",
    textDecoration: "none",
    lineHeight: 1.2,
  } satisfies CSSProperties,
};
