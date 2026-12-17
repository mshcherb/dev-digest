import type { CSSProperties } from "react";

export const s = {
  banner: {
    display: "flex",
    flexDirection: "column",
    gap: 4,
    padding: "10px 14px",
    fontSize: 13.5,
    lineHeight: 1.45,
    color: "var(--text-primary)",
    background: "var(--warn-bg)",
    borderWidth: 1,
    borderStyle: "solid",
    borderColor: "var(--warn)",
    borderRadius: 8,
  } satisfies CSSProperties,
  list: { margin: 0, paddingLeft: 18 } satisfies CSSProperties,
};
