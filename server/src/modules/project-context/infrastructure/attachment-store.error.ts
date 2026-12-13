/** Identifiers Postgres reports (`postgres` field name → label). Never `message` or `detail`. */
const SAFE_FIELDS = {
  code: 'code',
  constraint_name: 'constraint',
  table_name: 'table',
  column_name: 'column',
} as const;

/**
 * A failed attachment write that is safe to log. Drizzle puts the statement
 * parameters (document paths chosen by a repository) into its error: they are
 * not kept, and there is no `cause`.
 */
export class AttachmentStoreError extends Error {
  constructor(failure: unknown) {
    const source = ((failure as { cause?: unknown } | null)?.cause ?? failure) as Record<
      string,
      unknown
    > | null;
    const facts = Object.entries(SAFE_FIELDS).flatMap(([field, label]) => {
      const value = source?.[field];
      return typeof value === 'string' ? [`${label} ${value}`] : [];
    });
    super(`Could not store the context attachments (${facts.join(', ') || 'unknown database error'})`);
    this.name = 'AttachmentStoreError';
  }
}
