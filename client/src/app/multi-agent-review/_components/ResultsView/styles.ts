import type { CSSProperties } from "react";

export const s = {
  root: { display: "flex", flexDirection: "column", gap: 20, padding: "24px 32px" } satisfies CSSProperties,
  notice: {
    fontSize: 13,
    padding: "8px 12px",
    borderRadius: 6,
    color: "var(--warn)",
    background: "var(--bg-hover)",
  } satisfies CSSProperties,
  center: { display: "flex", flexDirection: "column", alignItems: "center", gap: 12, padding: "60px 24px", textAlign: "center" } satisfies CSSProperties,
  skeleton: { display: "flex", flexDirection: "column", gap: 12 } satisfies CSSProperties,
  link: { color: "var(--accent)", fontSize: 14 } satisfies CSSProperties,
} satisfies Record<string, CSSProperties>;
