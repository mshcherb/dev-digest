import type { CSSProperties } from "react";

export const s = {
  box: {
    margin: 0,
    padding: 0,
    listStyle: "none",
    position: "relative",
    maxHeight: 280,
    overflow: "auto",
    border: "1px solid var(--border)",
    borderRadius: 8,
    background: "var(--bg-surface)",
    fontFamily: "var(--font-mono, monospace)",
    fontSize: 12,
    lineHeight: 1.5,
  } satisfies CSSProperties,
  row: { display: "flex", gap: 8, padding: "0 10px" } satisfies CSSProperties,
  added: { background: "var(--ok-soft, rgba(46,160,67,0.15))" } satisfies CSSProperties,
  removed: { background: "var(--crit-soft, rgba(248,81,73,0.15))" } satisfies CSSProperties,
  sign: { width: 14, flex: "none", textAlign: "center", fontWeight: 600 } satisfies CSSProperties,
  text: { flex: 1, whiteSpace: "pre-wrap", wordBreak: "break-word", color: "var(--text-primary)" } satisfies CSSProperties,
  note: { fontSize: 13, color: "var(--text-secondary)", margin: 0 } satisfies CSSProperties,
  srOnly: {
    position: "absolute",
    width: 1,
    height: 1,
    overflow: "hidden",
    clip: "rect(0 0 0 0)",
    whiteSpace: "nowrap",
  } satisfies CSSProperties,
};
