import type { CSSProperties } from "react";

export const s = {
  list: { listStyle: "none", margin: 0, padding: 0 } satisfies CSSProperties,
  dir: { fontSize: 12.5, color: "var(--text-muted)", padding: "6px 8px 2px" } satisfies CSSProperties,
  file: {
    display: "flex",
    width: "100%",
    alignItems: "center",
    gap: 8,
    padding: "5px 8px",
    borderWidth: 0,
    borderRadius: 6,
    background: "transparent",
    color: "var(--text-primary)",
    textAlign: "left",
    cursor: "pointer",
    fontSize: 13,
  } satisfies CSSProperties,
  selected: { background: "var(--bg-hover)" } satisfies CSSProperties,
  name: { flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" } satisfies CSSProperties,
  badge: { fontSize: 11, color: "var(--text-secondary)" } satisfies CSSProperties,
  tokens: { fontSize: 11.5, color: "var(--text-muted)", whiteSpace: "nowrap" } satisfies CSSProperties,
};
