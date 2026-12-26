import type { CSSProperties } from "react";

export const POPOVER_WIDTH = 300;

export const s = {
  anchor: { display: "inline-block" } satisfies CSSProperties,
  popover: {
    width: POPOVER_WIDTH,
    display: "flex",
    flexDirection: "column",
    gap: 10,
    padding: 12,
    background: "var(--bg-elevated, var(--bg-primary))",
    borderWidth: 1,
    borderStyle: "solid",
    borderColor: "var(--border)",
    borderRadius: 8,
    boxShadow: "0 8px 24px rgba(0,0,0,.25)",
  } satisfies CSSProperties,
  warning: {
    display: "flex",
    alignItems: "center",
    gap: 6,
    fontSize: 12,
    color: "var(--warn)",
  } satisfies CSSProperties,
  bulk: { display: "flex", gap: 6 } satisfies CSSProperties,
  list: {
    display: "flex",
    flexDirection: "column",
    gap: 8,
    maxHeight: 240,
    overflowY: "auto",
  } satisfies CSSProperties,
  agentRow: { display: "flex", flexDirection: "column", gap: 1 } satisfies CSSProperties,
  agentHint: { fontSize: 11, color: "var(--text-muted)", marginLeft: 26 } satisfies CSSProperties,
  empty: { fontSize: 13, color: "var(--text-secondary)", display: "flex", flexDirection: "column", gap: 4 } satisfies CSSProperties,
  error: { fontSize: 12, color: "var(--crit)" } satisfies CSSProperties,
  footer: { display: "flex", flexDirection: "column", gap: 6 } satisfies CSSProperties,
} satisfies Record<string, CSSProperties>;
