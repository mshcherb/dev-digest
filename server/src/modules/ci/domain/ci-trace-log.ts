// Log lines of a CI trace that the read side reads back: the digest check (AC-59) and the severity counts of a run
// whose PR is not imported (AC-94). One writer (`ci-trace.mapper.ts`), one reader (the read model), one place for the text.
export type DigestStatus = 'matched' | 'unavailable';

export interface SeverityCounts {
  critical: number;
  warning: number;
  suggestion: number;
}

export const DIGEST_MATCHED_MSG = 'Artifact digest matches the downloaded zip (sha256)';
export const DIGEST_UNAVAILABLE_MSG = 'digest unavailable';

const COUNTS_PREFIX = 'Severity counts:';
const COUNTS_RE = /^Severity counts: critical=(\d+) warning=(\d+) suggestion=(\d+)$/;

export const severityCountsMsg = (c: SeverityCounts): string =>
  `${COUNTS_PREFIX} critical=${c.critical} warning=${c.warning} suggestion=${c.suggestion}`;

/** The counts a trace log recorded; zeros when there is no such line (a failed run, an older trace). */
export function parseSeverityCounts(log: readonly string[]): SeverityCounts {
  for (const line of log) {
    const m = COUNTS_RE.exec(line);
    if (m) return { critical: Number(m[1]), warning: Number(m[2]), suggestion: Number(m[3]) };
  }
  return { critical: 0, warning: 0, suggestion: 0 };
}

export const digestStatusFrom = (log: readonly string[]): DigestStatus =>
  log.includes(DIGEST_MATCHED_MSG) ? 'matched' : 'unavailable';
