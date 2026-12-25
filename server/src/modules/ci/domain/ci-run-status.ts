// Derived status of a stored CI run (AC-54). CI rows are only ever stored as `done` or `failed`.
export type CiRunStatus = 'succeeded' | 'no_findings' | 'failed';

/** `done` with at least one finding is `succeeded`, `done` with none is `no_findings`, `failed` stays `failed`. */
export function deriveCiRunStatus(status: 'done' | 'failed', findingsCount: number | null): CiRunStatus {
  if (status === 'failed') return 'failed';
  return (findingsCount ?? 0) > 0 ? 'succeeded' : 'no_findings';
}
