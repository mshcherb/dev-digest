import type { CSSProperties } from "react";

export const s = {
  diffInput: {
    whiteSpace: "pre",
    overflow: "auto",
    resize: "vertical",
    fontSize: 12.5,
    lineHeight: 1.5,
  } satisfies CSSProperties,
  select: { maxWidth: 260 } satisfies CSSProperties,
  count: { fontSize: 12, color: "var(--text-muted)" } satisfies CSSProperties,
} as const;
