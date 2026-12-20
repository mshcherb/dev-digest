import type { CSSProperties } from "react";

/** Colours are CSS variables; the text always carries the meaning (AC-94). */
export const s = {
  wrap: (tone: string): CSSProperties => ({
    display: "inline-flex",
    alignItems: "center",
    gap: 6,
    fontSize: 13,
    fontWeight: 600,
    color: tone,
    whiteSpace: "nowrap",
  }),
};
