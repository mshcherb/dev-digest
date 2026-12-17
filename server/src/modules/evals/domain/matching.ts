/** Size of a maximum matching of expectations `from..` over findings not in `blocked` (augmenting paths). */
function maxSize(candidates: readonly (readonly number[])[], from: number, blocked: ReadonlySet<number>, findingCount: number): number {
  const owner: (number | null)[] = new Array<number | null>(findingCount).fill(null);
  const augment = (e: number, seen: boolean[]): boolean => {
    for (const f of candidates[e] ?? []) {
      if (blocked.has(f) || seen[f]) continue;
      seen[f] = true;
      const current = owner[f] ?? null;
      if (current === null || augment(current, seen)) {
        owner[f] = e;
        return true;
      }
    }
    return false;
  };
  let size = 0;
  for (let e = from; e < candidates.length; e++) if (augment(e, new Array<boolean>(findingCount).fill(false))) size++;
  return size;
}

/**
 * One-to-one matching of the largest possible size. Among all maximum matchings the result is the first in
 * stored order: expectation 0 is served if some maximum matching serves it and takes the earliest finding that
 * still allows the maximum, then expectation 1, and so on (spec rule 5). `candidates[e]` lists the finding
 * indexes overlapping expectation `e`, in answer order. Returns the finding index per expectation or null.
 * Cost: expectations x candidates x one small matching; fine for 10 expectations and ~100 findings.
 */
export function maximumMatching(candidates: readonly (readonly number[])[], findingCount: number): (number | null)[] {
  const used = new Set<number>();
  let target = maxSize(candidates, 0, used, findingCount);
  const result: (number | null)[] = [];
  for (let e = 0; e < candidates.length; e++) {
    let chosen: number | null = null;
    if (target > 0) {
      for (const f of candidates[e] ?? []) {
        if (used.has(f)) continue;
        used.add(f);
        if (maxSize(candidates, e + 1, used, findingCount) === target - 1) {
          chosen = f;
          break;
        }
        used.delete(f);
      }
    }
    if (chosen !== null) target--;
    result.push(chosen);
  }
  return result;
}
