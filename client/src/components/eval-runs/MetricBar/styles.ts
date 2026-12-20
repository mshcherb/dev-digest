import type { CSSProperties } from "react";

export const s = {
  wrap: { display: "inline-flex", alignItems: "center", justifyContent: "flex-end", gap: 6 } satisfies CSSProperties,
  track: {
    display: "inline-block",
    width: 44,
    height: 6,
    borderRadius: 999,
    background: "var(--bg-surface)",
    overflow: "hidden",
    flex: "none",
  } satisfies CSSProperties,
  fill: { display: "block", height: "100%", borderRadius: 999 } satisfies CSSProperties,
  text: { minWidth: "4ch", textAlign: "right" } satisfies CSSProperties,
};
