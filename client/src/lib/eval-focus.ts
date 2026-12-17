/* Focus loss in the eval dialogs. A focused button that is removed, or becomes `disabled`, hands the
   focus to <body>, and a dialog on <body> gives a keyboard user no place to continue from. */

/** True when no element holds the focus, or the one that holds it is disabled and cannot take keys. */
export function focusIsLost(doc: Document = document): boolean {
  const active = doc.activeElement;
  if (!active || active === doc.body || active === doc.documentElement) return true;
  return active instanceof HTMLButtonElement || active instanceof HTMLInputElement ? active.disabled : false;
}
