import type { CSSProperties } from "react";

export const s = {
  body: { padding: "18px 24px" } satisfies CSSProperties,
  text: { fontSize: 14, lineHeight: 1.5, color: "var(--text-primary)", margin: 0, overflowWrap: "anywhere" } satisfies CSSProperties,
  footer: { display: "flex", flexDirection: "column", gap: 10 } satisfies CSSProperties,
  buttons: { display: "flex", gap: 8, justifyContent: "flex-end", alignItems: "center" } satisfies CSSProperties,
};
