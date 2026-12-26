/** Builders for the CI ingest tests: the artifact, the workflow run metadata and the zips (no network). */
import { createHash } from 'node:crypto';
import { zipSync, strToU8 } from 'fflate';
import type { WorkflowArtifact, WorkflowRun } from '@devdigest/shared';
import type { CiResultArtifact } from '@devdigest/shared';

export const RESULT_FILE = 'devdigest-result.json';
export const WORKFLOW_FILE = '.github/workflows/devdigest-review.yml';

/** A succeeded result that matches `runFixture()` and an installation with slug `reviewer`. */
export const artifactFixture = (over: Partial<CiResultArtifact> = {}): CiResultArtifact => ({
  schema_version: 2,
  status: 'succeeded',
  error: null,
  post_error: null,
  repo: 'acme/api',
  repo_id: 4242,
  pr_number: 7,
  commit_sha: 'abc123',
  run_id: 1000,
  run_attempt: 1,
  agent: 'Security Reviewer',
  agent_slug: 'reviewer',
  agent_version: 3,
  provider: 'openrouter',
  model: 'deepseek/deepseek-v4-flash',
  runner_version: '1.2.3',
  dependencies: { 'agent-runner': '1.2.3' },
  verdict: 'request_changes',
  score: 70,
  blockers: 1,
  gate_triggered: true,
  findings_count: 2,
  critical: 1,
  warning: 1,
  suggestion: 0,
  tokens_in: 1200,
  tokens_out: 300,
  cost_usd: 0.004,
  duration_ms: 8000,
  findings: [
    {
      severity: 'CRITICAL',
      category: 'security',
      title: 'SQL injection',
      file: 'src/db.ts',
      start_line: 10,
      end_line: 12,
      confidence: 0.9,
      rationale: 'The query is built from input.',
      suggestion: 'Use a parameter.',
    },
    {
      severity: 'WARNING',
      category: 'bug',
      title: 'Unchecked null',
      file: 'src/a.ts',
      start_line: 3,
      end_line: 3,
      confidence: 0.6,
      rationale: 'May be null.',
      suggestion: null,
    },
  ],
  findings_truncated: false,
  ...over,
});

export const runFixture = (over: Partial<WorkflowRun> = {}): WorkflowRun => ({
  id: 1000,
  attempt: 1,
  event: 'pull_request',
  path: WORKFLOW_FILE,
  headSha: 'abc123',
  conclusion: 'success',
  startedAt: '2026-12-25T10:00:00Z',
  htmlUrl: 'https://github.com/acme/api/actions/runs/1000',
  repositoryId: 4242,
  headRepositoryId: 4242,
  pullNumbers: [7],
  ...over,
});

export const artifactRef = (id: number, over: Partial<WorkflowArtifact> = {}): WorkflowArtifact => ({
  id,
  name: 'devdigest-result',
  sizeBytes: 500,
  digest: null,
  expired: false,
  ...over,
});

/** A zip of the given entries (name → text), deflated. */
export const zipOf = (entries: Record<string, string>): Uint8Array =>
  zipSync(Object.fromEntries(Object.entries(entries).map(([name, text]) => [name, strToU8(text)])));

/** The zip the runner uploads. */
export const resultZip = (artifact: unknown = artifactFixture()): Uint8Array =>
  zipOf({ [RESULT_FILE]: JSON.stringify(artifact) });

export const digestOf = (zip: Uint8Array): string => `sha256:${createHash('sha256').update(zip).digest('hex')}`;

/**
 * Rewrites the uncompressed size a one-entry zip declares (central directory and local header), so a bomb can
 * claim to be small. The compressed data is untouched.
 */
export function declareSize(zip: Uint8Array, size: number): Uint8Array {
  const out = zip.slice();
  const view = new DataView(out.buffer);
  for (let at = 0; at + 4 <= out.length; at++) {
    const sig = view.getUint32(at, true);
    if (sig === 0x04034b50) view.setUint32(at + 22, size, true);
    if (sig === 0x02014b50) view.setUint32(at + 24, size, true);
  }
  return out;
}
