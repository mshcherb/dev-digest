import type { CSSProperties } from "react";

export const s = {
  body: { padding: "16px 24px", display: "flex", flexDirection: "column", gap: 12, overflow: "auto" } satisfies CSSProperties,
  text: { margin: 0, fontSize: 13, color: "var(--text-primary)", lineHeight: 1.45 } satisfies CSSProperties,
  muted: { margin: 0, fontSize: 13, color: "var(--text-secondary)", lineHeight: 1.45 } satisfies CSSProperties,
  list: { margin: 0, paddingLeft: 18, fontSize: 13, color: "var(--text-primary)", lineHeight: 1.5 } satisfies CSSProperties,
  buttons: { display: "flex", gap: 8, justifyContent: "flex-end", alignItems: "center" } satisfies CSSProperties,
  footer: { display: "flex", flexDirection: "column", gap: 10 } satisfies CSSProperties,
};
