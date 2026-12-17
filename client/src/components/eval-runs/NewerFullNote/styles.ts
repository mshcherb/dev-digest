import type { CSSProperties } from "react";

export const s = {
  note: { fontSize: 13, color: "var(--text-secondary)", margin: 0, lineHeight: 1.45 } satisfies CSSProperties,
  link: { fontSize: 13, color: "var(--accent-text)", textDecoration: "underline" } satisfies CSSProperties,
};
