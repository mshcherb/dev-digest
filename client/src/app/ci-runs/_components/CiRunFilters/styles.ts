import type { CSSProperties } from "react";

export const s = {
  bar: { display: "flex", gap: 12, flexWrap: "wrap", alignItems: "flex-end" } satisfies CSSProperties,
  field: { minWidth: 170 } satisfies CSSProperties,
} as const;
