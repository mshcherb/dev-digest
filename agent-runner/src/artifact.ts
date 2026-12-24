import type { Finding } from '@devdigest/shared';
import { CiResultArtifact } from '@devdigest/shared';
import { RunnerError } from './errors.js';

/** Runner version string embedded in every artifact (informational only). */
export const RUNNER_VERSION = '1';

export interface BuildResultArtifactInput {
  findings: Finding[];
  costUsd: number | null;
  durationMs: number;
  agent: string;
  prNumber: number;
  /** "owner/name" of the repository the PR belongs to. */
  repo: string;
}

function severityCounts(findings: Finding[]): { critical: number; warning: number; suggestion: number } {
  const counts = { critical: 0, warning: 0, suggestion: 0 };
  for (const f of findings) {
    if (f.severity === 'CRITICAL') counts.critical++;
    else if (f.severity === 'WARNING') counts.warning++;
    else counts.suggestion++;
  }
  return counts;
}

/**
 * Build + validate the `devdigest-result.json` artifact (AC-26). Validated
 * against the SAME `CiResultArtifact` Zod contract the studio's ingest path
 * (T6) will `safeParse` on the way back in, so a malformed artifact fails
 * loudly here rather than silently on ingest.
 */
export function buildResultArtifact(input: BuildResultArtifactInput): CiResultArtifact {
  const counts = severityCounts(input.findings);
  const candidate = {
    schema_version: 2,
    status: 'succeeded',
    error: null,
    post_error: null,
    // Identity the runner does not resolve yet stays null (CI env identity is feature B, AC-28).
    repo: input.repo,
    repo_id: null,
    pr_number: input.prNumber,
    commit_sha: null,
    run_id: null,
    run_attempt: null,
    agent: input.agent,
    agent_slug: null,
    agent_version: null,
    provider: null,
    model: null,
    runner_version: RUNNER_VERSION,
    dependencies: null,
    verdict: null,
    score: null,
    blockers: null,
    gate_triggered: null,
    findings_count: input.findings.length,
    critical: counts.critical,
    warning: counts.warning,
    suggestion: counts.suggestion,
    tokens_in: null,
    tokens_out: null,
    cost_usd: input.costUsd,
    duration_ms: input.durationMs,
    findings: input.findings.map((f) => ({
      severity: f.severity,
      category: f.category,
      title: f.title,
      file: f.file,
      start_line: f.start_line,
      end_line: f.end_line,
      confidence: f.confidence,
      rationale: f.rationale,
      suggestion: f.suggestion ?? null,
    })),
    findings_truncated: false,
  };
  const result = CiResultArtifact.safeParse(candidate);
  if (!result.success) {
    // Should be unreachable — every field above is shaped to the schema. If
    // this ever fires it's a genuine internal bug, not a user/config error.
    throw new RunnerError(
      `Internal error: built result artifact failed CiResultArtifact validation: ${result.error.message}`,
    );
  }
  return result.data;
}
