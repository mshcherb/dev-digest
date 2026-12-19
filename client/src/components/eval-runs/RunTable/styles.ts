import type { CSSProperties } from "react";

/** Border longhands only; colours are CSS variables. */
export const s = {
  scroll: {
    position: "relative",
    overflowX: "auto",
    borderWidth: 1,
    borderStyle: "solid",
    borderColor: "var(--border)",
    borderRadius: 10,
    background: "var(--bg-elevated)",
  } satisfies CSSProperties,
  table: { width: "100%", borderCollapse: "collapse", fontSize: 13 } satisfies CSSProperties,
  th: {
    textAlign: "left",
    padding: "8px 6px",
    fontSize: 12,
    fontWeight: 700,
    color: "var(--text-muted)",
    verticalAlign: "bottom",
    borderBottomWidth: 1,
    borderBottomStyle: "solid",
    borderBottomColor: "var(--border)",
    background: "var(--bg-surface)",
  } satisfies CSSProperties,
  td: {
    padding: "8px 6px",
    verticalAlign: "top",
    color: "var(--text-primary)",
    borderBottomWidth: 1,
    borderBottomStyle: "solid",
    borderBottomColor: "var(--border)",
  } satisfies CSSProperties,
  num: { fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap", textAlign: "right" } satisfies CSSProperties,
  link: { color: "var(--accent-text)", textDecoration: "underline", whiteSpace: "nowrap" } satisfies CSSProperties,
  progress: { display: "block", marginTop: 2, fontSize: 12, color: "var(--text-secondary)" } satisfies CSSProperties,
  deleted: {
    marginLeft: 8,
    fontSize: 11,
    fontWeight: 600,
    padding: "1px 6px",
    borderRadius: 999,
    borderWidth: 1,
    borderStyle: "solid",
    borderColor: "var(--border-strong)",
    color: "var(--text-secondary)",
    whiteSpace: "nowrap",
  } satisfies CSSProperties,
  /** One short line of the details cell; version, scope and dataset are never cut. */
  line: { fontSize: 12, color: "var(--text-secondary)", whiteSpace: "nowrap" } satisfies CSSProperties,
  /** The model is the long part: it wraps inside the column, so it is readable without hover. */
  model: { maxWidth: 150, whiteSpace: "normal", overflowWrap: "anywhere" } satisfies CSSProperties,
  /** Date and version in the compact table: monospace, digits do not jump. */
  mono: { fontFamily: "var(--font-mono, ui-monospace, monospace)", fontSize: 12, whiteSpace: "nowrap" } satisfies CSSProperties,
  /** One line cut with an ellipsis; the full text is the tooltip. */
  cut: { maxWidth: 230, overflow: "hidden", textOverflow: "ellipsis" } satisfies CSSProperties,
  /** A disabled checkbox must not pass for an enabled one in the dark theme. */
  boxOff: { opacity: 0.35, cursor: "not-allowed" } satisfies CSSProperties,
  agentName: { overflowWrap: "anywhere" } satisfies CSSProperties,
  status: { marginTop: 2 } satisfies CSSProperties,
  thNum: { textAlign: "right" } satisfies CSSProperties,
  thBox: { width: 1, padding: "8px 2px 8px 8px" } satisfies CSSProperties,
  box: { width: 1, padding: "8px 2px 8px 8px" } satisfies CSSProperties,
  hidden: {
    position: "absolute",
    width: 1,
    height: 1,
    overflow: "hidden",
    clip: "rect(0 0 0 0)",
    whiteSpace: "nowrap",
  } satisfies CSSProperties,
};
