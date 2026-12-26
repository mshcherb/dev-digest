import type { Finding, Verdict } from '@devdigest/shared';
import { CiResultArtifact } from '@devdigest/shared';
import { RunnerError } from './errors.js';
import type { CiIdentity } from './context.js';
import { RUNNER_VERSION, dependencies } from './version.js';

/** Artifact limits (AC-32): at most 100 findings and capped texts. */
export const MAX_ARTIFACT_FINDINGS = 100;
export const MAX_TITLE_CHARS = 300;
export const MAX_LONG_TEXT_CHARS = 4000;
const MAX_CATEGORY_CHARS = 100;
const MAX_FILE_CHARS = 1024;
const MAX_NAME_CHARS = 200;
const MAX_ERROR_CHARS = 500;

/** Manifest fields the artifact snapshots. */
export interface ArtifactManifest {
  name: string;
  slug: string;
  version: number;
  provider: 'openai' | 'anthropic' | 'openrouter';
  model: string;
}

export interface BuildSucceededInput {
  identity: CiIdentity;
  manifest: ArtifactManifest;
  findings: Finding[];
  /** Deterministic verdict from the gate, never the model's. */
  verdict: Verdict;
  score: number | null;
  blockers: number;
  gateTriggered: boolean;
  tokensIn: number | null;
  tokensOut: number | null;
  costUsd: number | null;
  durationMs: number;
  postError?: string | null;
}

export interface BuildFailedInput {
  identity: CiIdentity;
  manifest?: ArtifactManifest | null;
  /** Already redacted by the caller (`redact`); cut to 500 here as a last guard. */
  error: string;
  durationMs: number;
}

const SEVERITY_ORDER: Record<string, number> = { CRITICAL: 0, WARNING: 1, SUGGESTION: 2 };

function cut(text: string, max: number): string {
  return text.length > max ? text.slice(0, max) : text;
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

/** Most severe first (stable for equal severity), first 100 kept, texts capped. */
function artifactFindings(findings: Finding[]): CiResultArtifact['findings'] {
  return [...findings]
    .sort((a, b) => (SEVERITY_ORDER[a.severity] ?? 3) - (SEVERITY_ORDER[b.severity] ?? 3))
    .slice(0, MAX_ARTIFACT_FINDINGS)
    .map((f) => ({
      severity: f.severity,
      category: cut(f.category, MAX_CATEGORY_CHARS),
      title: cut(f.title, MAX_TITLE_CHARS),
      file: cut(f.file, MAX_FILE_CHARS),
      start_line: f.start_line,
      end_line: f.end_line,
      confidence: f.confidence,
      rationale: cut(f.rationale, MAX_LONG_TEXT_CHARS),
      suggestion: f.suggestion == null ? null : cut(f.suggestion, MAX_LONG_TEXT_CHARS),
    }));
}

function validated(candidate: unknown): CiResultArtifact {
  const result = CiResultArtifact.safeParse(candidate);
  if (!result.success) {
    // Every field is shaped to the schema above, so this is an internal bug, not user input.
    throw new RunnerError(
      `Internal error: built result artifact failed CiResultArtifact validation: ${result.error.message}`,
    );
  }
  return result.data;
}

function identityFields(identity: CiIdentity) {
  return {
    repo: cut(identity.repo, MAX_NAME_CHARS),
    repo_id: identity.repoId,
    pr_number: identity.prNumber,
    commit_sha: identity.headSha,
    run_id: identity.runId,
    run_attempt: identity.runAttempt,
  };
}

/** The succeeded artifact (AC-28): every field resolved, counts over ALL findings. */
export function buildSucceededArtifact(input: BuildSucceededInput): CiResultArtifact {
  const counts = severityCounts(input.findings);
  const kept = artifactFindings(input.findings);
  return validated({
    schema_version: 2,
    status: 'succeeded',
    error: null,
    post_error: input.postError ? cut(input.postError, MAX_ERROR_CHARS) : null,
    ...identityFields(input.identity),
    agent: cut(input.manifest.name, MAX_NAME_CHARS),
    agent_slug: input.manifest.slug,
    agent_version: input.manifest.version,
    provider: input.manifest.provider,
    model: input.manifest.model,
    runner_version: RUNNER_VERSION,
    dependencies: dependencies(),
    verdict: input.verdict,
    score: input.score,
    blockers: input.blockers,
    gate_triggered: input.gateTriggered,
    findings_count: input.findings.length,
    critical: counts.critical,
    warning: counts.warning,
    suggestion: counts.suggestion,
    tokens_in: input.tokensIn,
    tokens_out: input.tokensOut,
    cost_usd: input.costUsd,
    duration_ms: Math.round(input.durationMs),
    findings: kept,
    findings_truncated: input.findings.length > kept.length,
  });
}

/** The failed artifact (AC-29): resolved identity only, no findings, a redacted error. */
export function buildFailedArtifact(input: BuildFailedInput): CiResultArtifact {
  const m = input.manifest ?? null;
  return validated({
    schema_version: 2,
    status: 'failed',
    error: cut(input.error, MAX_ERROR_CHARS),
    post_error: null,
    ...identityFields(input.identity),
    agent: m ? cut(m.name, MAX_NAME_CHARS) : null,
    agent_slug: m?.slug ?? null,
    agent_version: m?.version ?? null,
    provider: m?.provider ?? null,
    model: m?.model ?? null,
    runner_version: RUNNER_VERSION,
    dependencies: dependencies(),
    verdict: null,
    score: null,
    blockers: null,
    gate_triggered: null,
    findings_count: 0,
    critical: 0,
    warning: 0,
    suggestion: 0,
    tokens_in: null,
    tokens_out: null,
    cost_usd: null,
    duration_ms: Math.round(input.durationMs),
    findings: [],
    findings_truncated: false,
  });
}
