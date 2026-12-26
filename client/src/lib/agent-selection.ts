/* agent-selection.ts — pure rules for choosing agents to run on one PR (picker and Configure run). */

/** The server rejects more agents than this in one request (`invalid_run_request`). */
export const MAX_AGENTS_PER_RUN = 8;

/** More agents selected than one request may carry. */
export function isOverLimit(count: number): boolean {
  return count > MAX_AGENTS_PER_RUN;
}

/** Everything selected → nothing selected; otherwise every id in `ids` selected. */
export function toggleAll(ids: readonly string[], selected: ReadonlySet<string>): Set<string> {
  const allSelected = ids.length > 0 && ids.every((id) => selected.has(id));
  return allSelected ? new Set() : new Set(ids);
}

/** Add `id` to the selection, or remove it when it is already there. */
export function toggleId(selected: ReadonlySet<string>, id: string): Set<string> {
  const next = new Set(selected);
  if (next.has(id)) next.delete(id);
  else next.add(id);
  return next;
}

/** The selected ids in the order of the agent list (the order the run request is sent in). */
export function selectedInListOrder(ids: readonly string[], selected: ReadonlySet<string>): string[] {
  return ids.filter((id) => selected.has(id));
}
