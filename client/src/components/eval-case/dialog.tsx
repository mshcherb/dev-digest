/* Shared pieces of the eval dialogs: the portal that keeps their events away from the page behind,
   and the one-line error text. */
"use client";

import React from "react";
import { createPortal } from "react-dom";
import { useTranslations } from "next-intl";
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
 */
export function DialogPortal({ children }: { children: React.ReactNode }) {
  if (typeof document === "undefined") return null;
  const stop = (e: React.SyntheticEvent) => e.stopPropagation();
  const stopKey = (e: React.KeyboardEvent) => {
    if (e.key !== "Escape" && e.key !== "Tab") e.stopPropagation();
  };
  return createPortal(
    <div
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
