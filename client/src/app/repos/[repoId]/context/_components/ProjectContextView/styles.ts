import type { CSSProperties } from "react";

export const s = {
  container: { padding: "24px 32px 44px", maxWidth: 1200, margin: "0 auto" } satisfies CSSProperties,
  header: { display: "flex", flexWrap: "wrap", alignItems: "flex-end", gap: 16, marginBottom: 20 } satisfies CSSProperties,
  titles: { minWidth: 0 } satisfies CSSProperties,
  h1: { fontSize: 24, fontWeight: 700, letterSpacing: "-0.02em" } satisfies CSSProperties,
  subtitle: { fontSize: 14, color: "var(--text-secondary)", marginTop: 4 } satisfies CSSProperties,
  actions: { marginLeft: "auto" } satisfies CSSProperties,
  split: { display: "grid", gridTemplateColumns: "minmax(260px, 340px) 1fr", gap: 16, alignItems: "start" } satisfies CSSProperties,
  pane: {
    borderWidth: 1,
    borderStyle: "solid",
    borderColor: "var(--border)",
    borderRadius: 10,
    background: "var(--bg-surface)",
    padding: 12,
    minWidth: 0,
  } satisfies CSSProperties,
  preview: { padding: 16 } satisfies CSSProperties,
  note: { fontSize: 13.5, color: "var(--text-secondary)" } satisfies CSSProperties,
  footer: {
    display: "flex",
    flexWrap: "wrap",
    gap: 12,
    marginTop: 12,
    fontSize: 13,
    color: "var(--text-muted)",
  } satisfies CSSProperties,
  skeletons: { display: "flex", flexDirection: "column", gap: 8 } satisfies CSSProperties,
};
