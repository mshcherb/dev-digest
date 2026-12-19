import type { CSSProperties } from "react";

export const s = {
  result: { display: "inline-flex", alignItems: "center", gap: 5 } satisfies CSSProperties,
} as const;
