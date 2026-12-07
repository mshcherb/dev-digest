import type { CSSProperties } from "react";

export const s = {
  wrap: { maxWidth: 760 } satisfies CSSProperties,
  inherit: { fontSize: 12.5, color: "var(--text-muted)", marginBottom: 12 } satisfies CSSProperties,
  serialized: { marginTop: 20, maxWidth: 760 } satisfies CSSProperties,
  h3: { fontSize: 12.5, fontWeight: 700, color: "var(--text-secondary)", marginBottom: 6 } satisfies CSSProperties,
  pre: {
    margin: 0,
    padding: 12,
    borderRadius: 7,
    borderWidth: 1,
    borderStyle: "solid",
    borderColor: "var(--border)",
    background: "var(--bg-elevated)",
    fontSize: 12,
    whiteSpace: "pre-wrap",
    overflowWrap: "anywhere",
    maxHeight: 360,
    overflow: "auto",
  } satisfies CSSProperties,
} as const;
