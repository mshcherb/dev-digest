import type { CSSProperties } from "react";

export const s = {
  tiles: { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))", gap: 10 } satisfies CSSProperties,
};
