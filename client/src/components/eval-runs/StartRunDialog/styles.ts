import type { CSSProperties } from "react";

export const s = {
  body: { padding: "18px 24px", display: "flex", flexDirection: "column", gap: 12 } satisfies CSSProperties,
  text: { fontSize: 14, lineHeight: 1.5, overflowWrap: "anywhere", color: "var(--text-primary)", margin: 0 } satisfies CSSProperties,
  footer: { display: "flex", flexDirection: "column", gap: 10 } satisfies CSSProperties,
  buttons: { display: "flex", gap: 8, justifyContent: "flex-end", alignItems: "center" } satisfies CSSProperties,
  error: { display: "flex", flexDirection: "column", gap: 6, fontSize: 13, color: "var(--crit)", lineHeight: 1.45 } satisfies CSSProperties,
  link: { color: "var(--accent-text)", textDecoration: "underline" } satisfies CSSProperties,
};
