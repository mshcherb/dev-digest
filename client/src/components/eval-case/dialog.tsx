/* Shared pieces of the eval dialogs: the portal that keeps their events away from the page behind,
   and the one-line error text. */
"use client";

import React from "react";
import { createPortal } from "react-dom";
import { useTranslations } from "next-intl";
import { Button, type ButtonProps } from "@devdigest/ui";
import { focusIsLost } from "@/lib/eval-focus";
import { evalErrorKey, evalErrorValues } from "@/lib/eval-format";
import { s } from "./styles";

/**
 * Render a dialog in `document.body`. A finding card that is accepted or dismissed has
 * `opacity: 0.6` and `overflow: hidden`, which would dim and clip a dialog rendered inside it.
 *
 * React events of a portal still bubble through the React tree to the card that opened the dialog,
 * so a click inside would toggle the card. Mouse and pointer events, and every key except Escape
 * and Tab (which `useDialogFocus` reads on `document`), stop here. This also keeps the window
 * shortcuts of the page (`a`, `d`, `j`, `k`) from reacting to keys typed in the dialog.
 *
 * Focus rescue: when a re-render leaves the focus on <body> (the focused button was removed, e.g.
 * Save of an edit that ends), the focus goes to `[data-focus-fallback]` inside the dialog, else to
 * the dialog itself. The first render is left to `useDialogFocus`.
 */
export function DialogPortal({ children }: { children: React.ReactNode }) {
  const root = React.useRef<HTMLDivElement>(null);
  const mounted = React.useRef(false);
  React.useEffect(() => {
    if (!mounted.current) {
      mounted.current = true;
      return;
    }
    if (!focusIsLost() || !root.current) return;
    const target =
      root.current.querySelector<HTMLElement>("[data-focus-fallback]:not(:disabled)") ??
      root.current.querySelector<HTMLElement>("[role=dialog]");
    target?.focus();
  });
  if (typeof document === "undefined") return null;
  const stop = (e: React.SyntheticEvent) => e.stopPropagation();
  const stopKey = (e: React.KeyboardEvent) => {
    if (e.key !== "Escape" && e.key !== "Tab") e.stopPropagation();
  };
  return createPortal(
    <div
      ref={root}
      onClick={stop}
      onDoubleClick={stop}
      onMouseDown={stop}
      onMouseUp={stop}
      onPointerDown={stop}
      onContextMenu={stop}
      onKeyDown={stopKey}
      onKeyUp={stop}
    >
      {children}
    </div>,
    document.body,
  );
}

/** Our own text for an error of an eval request; never the server's or the provider's. */
export function ErrorLine({ error }: { error: unknown }) {
  const t = useTranslations("eval");
  return (
    <div role="alert" style={s.error}>
      {t(evalErrorKey(error), evalErrorValues(error))}
    </div>
  );
}

/**
 * A button that stays focusable while its request runs: `aria-disabled` plus a click guard instead
 * of `disabled`, because a focused button that becomes `disabled` drops the focus to <body>.
 * `disabled` still means a real `disabled` (use it for reasons that do not follow a click).
 */
export function PendingButton({ pending = false, icon, onClick, style, ...rest }: ButtonProps & { pending?: boolean }) {
  return (
    <Button
      {...rest}
      icon={pending ? "RefreshCw" : icon}
      aria-disabled={pending || undefined}
      aria-busy={pending || undefined}
      style={pending ? { opacity: 0.6, cursor: "progress", ...style } : style}
      onClick={(e) => {
        if (pending) return;
        onClick?.(e);
      }}
    />
  );
}
