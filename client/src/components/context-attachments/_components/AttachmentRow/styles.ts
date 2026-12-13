import type { CSSProperties } from "react";

export const s = {
  row: (attached: boolean, dragging: boolean, over: boolean, missing: boolean): CSSProperties => ({
    display: "flex",
    alignItems: "center",
    gap: 11,
    padding: "9px 12px",
    borderRadius: 7,
    borderWidth: 1,
    borderStyle: over ? "dashed" : "solid",
    borderColor: over ? "var(--accent)" : "var(--border)",
    background: attached ? "var(--bg-hover)" : "var(--bg-elevated)",
    opacity: dragging ? 0.4 : missing ? 0.55 : attached ? 1 : 0.8,
  }),
  handle: (draggable: boolean): CSSProperties => ({
    display: "inline-flex",
    flexShrink: 0,
    cursor: draggable ? "grab" : "default",
    color: "var(--text-muted)",
    visibility: draggable ? "visible" : "hidden",
  }),
  name: { flex: 1, minWidth: 0 } satisfies CSSProperties,
  path: { fontSize: 12.5, fontWeight: 600, color: "var(--text-primary)", wordBreak: "break-all" } satisfies CSSProperties,
  chip: {
    flexShrink: 0,
    padding: "1px 8px",
    borderRadius: 999,
    borderWidth: 1,
    borderStyle: "solid",
    borderColor: "var(--border)",
    fontSize: 11.5,
    color: "var(--text-secondary)",
  } satisfies CSSProperties,
  tokens: { flexShrink: 0, fontSize: 12, color: "var(--text-muted)" } satisfies CSSProperties,
  missing: { flexShrink: 0, fontSize: 12, color: "var(--text-muted)", fontStyle: "italic" } satisfies CSSProperties,
} as const;
