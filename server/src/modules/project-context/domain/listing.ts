/** Plain code-point comparison (never `localeCompare`): upper case sorts first. */
export function comparePaths(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/** Sort by path (code-point order) and keep the first `limit`; `totalFound` counts all. */
export function sortAndCap<T extends { path: string }>(
  items: readonly T[],
  limit: number,
): { items: T[]; totalFound: number } {
  const sorted = [...items].sort((x, y) => comparePaths(x.path, y.path));
  return { items: sorted.slice(0, limit), totalFound: sorted.length };
}
