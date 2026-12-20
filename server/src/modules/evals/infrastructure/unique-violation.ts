/**
 * The constraint name of a Postgres unique violation (`23505`), or null for any other failure.
 * Drizzle wraps the driver error in `cause`; the raw error is checked first.
 */
export function uniqueViolation(failure: unknown): string | null {
  for (const candidate of [failure, (failure as { cause?: unknown } | null)?.cause]) {
    const e = candidate as { code?: unknown; constraint_name?: unknown } | null;
    if (e && e.code === '23505' && typeof e.constraint_name === 'string') return e.constraint_name;
  }
  return null;
}
