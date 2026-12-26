import type { CSSProperties } from "react";

/** Gap between columns in px; the column width below subtracts four of them (five columns fit). */
const GAP = 12;

export const s = {
  strip: { display: "flex", gap: GAP, overflowX: "auto", paddingBottom: 8, alignItems: "stretch" } satisfies CSSProperties,
  column: {
    minWidth: 220,
    flexGrow: 0,
    flexShrink: 0,
    flexBasis: `calc((100% - ${GAP * 4}px) / 5)`,
  } satisfies CSSProperties,
} satisfies Record<string, CSSProperties>;
