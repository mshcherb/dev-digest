import type { CSSProperties } from "react";

/** Colours of the diff rows are the ones of the DiffViewer (`--code-add`, `--code-del`). */
export const s = {
  list: { display: "flex", flexDirection: "column", gap: 10 } satisfies CSSProperties,
  empty: { fontSize: 13, color: "var(--text-muted)" } satisfies CSSProperties,
  file: {
    borderWidth: 1,
    borderStyle: "solid",
    borderColor: "var(--border)",
    borderRadius: 7,
    overflow: "hidden",
    background: "var(--bg-elevated)",
  } satisfies CSSProperties,
  path: {
    display: "flex",
    alignItems: "center",
    gap: 10,
    margin: 0,
    padding: "8px 12px",
    fontSize: 13,
    fontWeight: 600,
    background: "var(--bg-surface)",
    overflowWrap: "anywhere",
  } satisfies CSSProperties,
  rows: { overflowX: "auto" } satisfies CSSProperties,
  hunk: { padding: "2px 12px", fontSize: 12, color: "var(--text-muted)", background: "var(--bg-surface)" } satisfies CSSProperties,
  noChanges: { padding: "8px 12px", fontSize: 12, color: "var(--text-muted)" } satisfies CSSProperties,
  lineNo: {
    width: 44,
    flexShrink: 0,
    textAlign: "right",
    paddingRight: 8,
    color: "var(--text-muted)",
    userSelect: "none",
  } satisfies CSSProperties,
  text: { flex: 1, whiteSpace: "pre", paddingRight: 12 } satisfies CSSProperties,
  mark: {
    flexShrink: 0,
    alignSelf: "center",
    marginRight: 12,
    fontSize: 11,
    fontWeight: 700,
    padding: "0 6px",
    borderRadius: 999,
    background: "var(--accent-bg)",
    color: "var(--accent)",
  } satisfies CSSProperties,
  /** Whole-file mark sits in the heading, after the path. */
  wholeMark: { marginLeft: "auto", marginRight: 0 } satisfies CSSProperties,
  row(kind: "add" | "del" | "ctx", expected: boolean): CSSProperties {
    return {
      display: "flex",
      alignItems: "stretch",
      fontSize: 13,
      lineHeight: "20px",
      background: kind === "add" ? "var(--code-add)" : kind === "del" ? "var(--code-del)" : "transparent",
      // A stripe in the sign colour: the faint tint alone is hard to see in a dark theme.
      boxShadow:
        kind === "add"
          ? "inset 3px 0 0 var(--code-add-text)"
          : kind === "del"
            ? "inset 3px 0 0 var(--code-del-text)"
            : undefined,
      ...(expected
        ? { outlineWidth: 2, outlineStyle: "solid", outlineColor: "var(--accent)", outlineOffset: -2 }
        : null),
    };
  },
  sign(kind: "add" | "del" | "ctx"): CSSProperties {
    return {
      width: 14,
      flexShrink: 0,
      fontWeight: 700,
      textAlign: "center",
      color: kind === "add" ? "var(--code-add-text)" : kind === "del" ? "var(--code-del-text)" : "var(--text-muted)",
    };
  },
};
