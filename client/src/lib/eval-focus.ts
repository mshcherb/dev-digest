/* Focus loss in the eval dialogs. A focused button that is removed, or becomes `disabled`, hands the
   focus to <body>, and a dialog on <body> gives a keyboard user no place to continue from. */
import React from "react";

/** True when no element holds the focus, or the one that holds it is disabled and cannot take keys. */
export function focusIsLost(doc: Document = document): boolean {
  const active = doc.activeElement;
  if (!active || active === doc.body || active === doc.documentElement) return true;
  return active instanceof HTMLButtonElement || active instanceof HTMLInputElement ? active.disabled : false;
}

/**
 * After a start the dialog closes and "Run all evals" turns disabled (a run is in progress), so the
 * focus would fall to <body>. The stable heading of the run history receives it instead, once the run
 * list shows the new run. Put `headingRef` on that heading (`tabIndex={-1}`) and call `onStarted` from
 * the start dialog; `startOpen` is true while any start dialog is open.
 */
export function useFocusAfterRunStart(running: boolean, startOpen: boolean) {
  const headingRef = React.useRef<HTMLHeadingElement>(null);
  const started = React.useRef(false);
  React.useEffect(() => {
    if (startOpen) started.current = false;
    if (!started.current || startOpen || !running) return;
    started.current = false;
    if (focusIsLost()) headingRef.current?.focus();
  }, [running, startOpen]);
  const onStarted = React.useCallback(() => {
    started.current = true;
  }, []);
  return { headingRef, onStarted };
}

/**
 * Scroll the nearest scrollable ancestor (the body of the dialog) just enough to show `el`. Only that
 * box moves: `scrollIntoView` also scrolls ancestors with `overflow: hidden`, up to the app shell.
 */
export function revealInScrollParent(el: HTMLElement, margin = 12): void {
  for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
    const overflow = getComputedStyle(p).overflowY;
    if ((overflow !== "auto" && overflow !== "scroll") || p.scrollHeight <= p.clientHeight) continue;
    const box = p.getBoundingClientRect();
    const rect = el.getBoundingClientRect();
    if (rect.top < box.top) p.scrollTop -= box.top - rect.top + margin;
    else if (rect.bottom > box.bottom) p.scrollTop += rect.bottom - box.bottom + margin;
    return;
  }
}

/**
 * After a rejected save: put the focus on the field the error belongs to (or on the error line itself)
 * and bring the error text into view inside the dialog. The focus call does not scroll by itself.
 */
export function focusRejected(field: HTMLElement | null, message: HTMLElement | null): void {
  const target = field ?? message;
  if (!target) return;
  target.focus({ preventScroll: true });
  if (field) revealInScrollParent(field);
  if (message) revealInScrollParent(message);
}
