import type { CSSProperties } from "react";

export const s = {
  root: { display: "flex", flexDirection: "column", gap: 12, minWidth: 0 } satisfies CSSProperties,
  path: { fontSize: 14, fontWeight: 600, wordBreak: "break-all" } satisfies CSSProperties,
  meta: {
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    gap: 12,
    fontSize: 12.5,
    color: "var(--text-secondary)",
  } satisfies CSSProperties,
  label: {
    padding: "1px 8px",
    borderRadius: 999,
    borderWidth: 1,
    borderStyle: "solid",
    borderColor: "var(--border)",
    fontSize: 11.5,
    color: "var(--text-secondary)",
  } satisfies CSSProperties,
  body: { fontSize: 14, minWidth: 0, overflowWrap: "anywhere" } satisfies CSSProperties,
  note: { fontSize: 13.5, color: "var(--text-secondary)" } satisfies CSSProperties,
};
