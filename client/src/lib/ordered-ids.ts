/* ordered-ids.ts — pure helpers for an ordered list of ids (agent skills, attached documents). */

/** Attach (at the end) or detach an id. */
export function setLinked(ids: string[], id: string, linked: boolean): string[] {
  if (!linked) return ids.filter((x) => x !== id);
  return ids.includes(id) ? ids : [...ids, id];
}

/**
 * Move `id` one step up or down among the visible ids (a filtered list skips hidden neighbours).
 * Returns `ids` unchanged at either end.
 */
export function stepBy(
  ids: string[],
  id: string,
  delta: -1 | 1,
  isVisible: (id: string) => boolean,
): string[] {
  const visible = ids.filter(isVisible);
  const index = visible.indexOf(id);
  const target = index === -1 ? undefined : visible[index + delta];
  return target === undefined ? ids : moveTo(ids, id, target);
}

/** Move `id` to the position `targetId` holds now. */
export function moveTo(ids: string[], id: string, targetId: string): string[] {
  const from = ids.indexOf(id);
  const to = ids.indexOf(targetId);
  if (from === -1 || to === -1 || from === to) return ids;
  const next = ids.filter((x) => x !== id);
  next.splice(to, 0, id);
  return next;
}
