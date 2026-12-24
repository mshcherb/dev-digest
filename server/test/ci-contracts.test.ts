// Covers:
// - AC-01: AgentManifest requires an integer version >= 1 and a slug; a full manifest parses; skills null and defaults still normalise
// - AC-18 / AC-24 / E-1: CiExportInput defaults (gha, opened+synchronize, github_review), action open_pr|zip, 1..3 triggers from the allowed set, optional base / workflow_override / confirm_replace
// - E-2 (SPEC-05 Contracts): CiFilesRequest is CiExportInput without action; CiFilesResponse carries files and runner file sizes
// - AC-22 / E-3: CiInstallationStatus is exactly pr_open|merged|closed|failed|replaced; CiInstallation carries the recorded fields
// - E-4: CiExport allows installation null (zip) and a full installation (PR)
// - AC-28: CiResultArtifact v2 succeeded sample parses; schema_version 1 is rejected
// - AC-29: CiResultArtifact failed sample parses with nulls for fields a failed run cannot resolve; error and post_error are capped at 500
// - AC-32: CiResultArtifact caps findings at 100 and cuts title 300, rationale and suggestion 4000
// - SR-3 / AC-17: CiExportInput.workflow_override holds at most 65536 characters
// - SR-4 / AC-32 / AC-39: CiArtifactFinding category 100, file 1024; CiResultArtifact repo/agent/provider/model 200, agent_slug 100, commit_sha 64, runner_version 64, dependencies 50 entries with keys 214 and values 64 (CiRunDetail mirrors them)
// - AC-54 / AC-53: CiRun status is succeeded|no_findings|failed only; CiRunsPage holds at most 50 rows with a nullable cursor
// - AC-45 / AC-50: CiRun pr_number is a nullable integer (null parses and stays null, a non-integer fails)
// - AC-59 / AC-41: CiRunDetail adds dependencies, digest status, error and findings that each carry a FindingAttribution
// - AC-51: CiRefreshResult carries the counts, the rejects with reasons and the per-repository errors
import { describe, it, expect } from 'vitest';
import * as shared from '../src/vendor/shared/index.js';

type Schema = { parse: (v: unknown) => any; safeParse: (v: unknown) => { success: boolean; data?: any } };

// Reads a schema off the barrel and fails with a clear message when it is not exported yet.
function schema(name: string): Schema {
  const s = (shared as Record<string, unknown>)[name];
  expect(s, `${name} is exported from @devdigest/shared`).toBeDefined();
  return s as Schema;
}

const ok = (s: Schema, v: unknown) => s.safeParse(v).success;

const NOW = '2026-12-24T10:00:00.000Z';
const str = (n: number) => 'x'.repeat(n);

const manifest = {
  name: 'Security reviewer',
  slug: 'security-reviewer',
  version: 3,
  provider: 'openrouter',
  model: 'anthropic/claude-sonnet-4',
  system_prompt: 'You review code.',
  skills: ['owasp'],
  strategy: 'single-pass',
  ci_fail_on: 'warning',
};

const exportInput = { repo: 'octo/demo' };

const installation = {
  id: 'inst-1',
  agent_id: 'agent-1',
  repo: 'octo/demo',
  target_type: 'gha',
  installed_at: NOW,
  status: 'pr_open',
  workflow_version: 1,
  repo_github_id: 123456,
  agent_slug: 'security-reviewer',
  pr_url: 'https://github.com/octo/demo/pull/7',
  pr_number: 7,
  branch: 'devdigest/ci',
  post_as: 'github_review',
  triggers: ['opened', 'synchronize'],
  fail_on: 'critical',
  agent_version: 3,
  error: null,
  last_synced_at: null,
};

const artFinding = {
  severity: 'WARNING',
  category: 'bug',
  title: 'Null deref',
  file: 'src/a.ts',
  start_line: 3,
  end_line: 5,
  confidence: 0.9,
  rationale: 'because',
  suggestion: null,
};

const succeeded = {
  schema_version: 2,
  status: 'succeeded',
  error: null,
  post_error: null,
  repo: 'octo/demo',
  repo_id: 123456,
  pr_number: 7,
  commit_sha: 'a'.repeat(40),
  run_id: 9876543210,
  run_attempt: 1,
  agent: 'Security reviewer',
  agent_slug: 'security-reviewer',
  agent_version: 3,
  provider: 'openrouter',
  model: 'anthropic/claude-sonnet-4',
  runner_version: '0.1.0',
  dependencies: { runner: '0.1.0', node: '22.1.0', 'reviewer-core': '0.3.0' },
  verdict: 'comment',
  score: 72,
  blockers: 0,
  gate_triggered: false,
  findings_count: 1,
  critical: 0,
  warning: 1,
  suggestion: 0,
  tokens_in: 1000,
  tokens_out: 200,
  cost_usd: 0.01,
  duration_ms: 4200,
  findings: [artFinding],
  findings_truncated: false,
};

// A run that failed before any identity or result was resolved: only what a failed run always knows is set.
const failed = {
  ...succeeded,
  status: 'failed',
  error: 'Manifest .devdigest/agents/ holds 2 files',
  repo_id: null,
  pr_number: null,
  commit_sha: null,
  run_id: null,
  run_attempt: null,
  agent: null,
  agent_slug: null,
  agent_version: null,
  provider: null,
  model: null,
  dependencies: null,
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
  findings: [],
};

const attribution = {
  run_id: 'run-1', agent_id: 'agent-1', agent_name: 'Security reviewer', agent_version: 3, source: 'ci', multi_run_id: null,
};

const runRow = {
  id: 'run-1',
  ci_installation_id: 'inst-1',
  agent_id: 'agent-1',
  agent_name: 'Security reviewer',
  agent_version: 3,
  repo: 'octo/demo',
  pr_number: 7,
  pr_id: 'pr-1',
  pr_title: 'Add login',
  commit_sha: 'a'.repeat(40),
  status: 'succeeded',
  verdict: 'comment',
  score: 72,
  blockers: 0,
  critical: 0,
  warning: 1,
  suggestion: 0,
  findings_count: 1,
  tokens_in: 1000,
  tokens_out: 200,
  cost_usd: 0.01,
  duration_ms: 4200,
  ran_at: NOW,
  actions_run_id: 9876543210,
  actions_run_attempt: 1,
  job_url: 'https://github.com/octo/demo/actions/runs/9876543210/job/1',
  runner_version: '0.1.0',
  model: 'anthropic/claude-sonnet-4',
};

const detailFinding = {
  id: 'f1', severity: 'WARNING', category: 'bug', title: 'Null deref', file: 'src/a.ts', start_line: 3, end_line: 5,
  confidence: 0.9, rationale: 'because', suggestion: null, attribution,
};

const runDetail = {
  ...runRow,
  dependencies: { runner: '0.1.0', node: '22.1.0', 'reviewer-core': '0.3.0' },
  digest_status: 'matched',
  error: null,
  findings: [detailFinding],
};

describe('shared export-to-CI contract', () => {
  it('AC-01: AgentManifest requires an integer version >= 1 and a slug', () => {
    const M = schema('AgentManifest');
    // A full manifest keeps version and slug.
    const parsed = M.parse(manifest);
    expect(parsed.version).toBe(3);
    expect(parsed.slug).toBe('security-reviewer');
    // Missing version or slug fails the schema (AC-01 Verify).
    const { version: _v, ...noVersion } = manifest;
    const { slug: _s, ...noSlug } = manifest;
    expect(ok(M, noVersion)).toBe(false);
    expect(ok(M, noSlug)).toBe(false);
    // Version bounds: 1 is the first valid value, 0, negatives and fractions are not.
    expect(ok(M, { ...manifest, version: 1 })).toBe(true);
    expect(ok(M, { ...manifest, version: 0 })).toBe(false);
    expect(ok(M, { ...manifest, version: -1 })).toBe(false);
    expect(ok(M, { ...manifest, version: 1.5 })).toBe(false);
    expect(ok(M, { ...manifest, slug: undefined })).toBe(false);
  });

  it('AC-01: AgentManifest still normalises skills and applies the old defaults', () => {
    const M = schema('AgentManifest');
    // YAML `skills:` with no value is null; both null and missing become [].
    expect(M.parse({ ...manifest, skills: null }).skills).toEqual([]);
    const minimal = { name: 'A', slug: 'a', version: 1, model: 'm', system_prompt: 'p' };
    const parsed = M.parse(minimal);
    expect(parsed.skills).toEqual([]);
    expect(parsed.provider).toBe('openrouter');
    expect(parsed.strategy).toBe('auto');
    expect(parsed.ci_fail_on).toBe('critical');
  });

  it('AC-18: CiExportInput defaults to gha, opened+synchronize and a GitHub review', () => {
    const I = schema('CiExportInput');
    const parsed = I.parse(exportInput);
    expect(parsed.target).toBe('gha');
    expect(parsed.triggers).toEqual(['opened', 'synchronize']);
    expect(parsed.post_as).toBe('github_review');
    // base falls back to the repository default branch on the server, so the contract leaves it unset.
    expect(parsed.base).toBeUndefined();
    expect(parsed.workflow_override).toBeUndefined();
    expect(parsed.confirm_replace).toBeUndefined();
  });

  it('AC-18: CiExportInput requires a repo and keeps the optional fields it is given', () => {
    const I = schema('CiExportInput');
    expect(ok(I, {})).toBe(false);
    expect(ok(I, { repo: '' })).toBe(false);
    const parsed = I.parse({ ...exportInput, base: 'develop', workflow_override: 'name: x', confirm_replace: true });
    expect(parsed.base).toBe('develop');
    expect(parsed.workflow_override).toBe('name: x');
    expect(parsed.confirm_replace).toBe(true);
    expect(ok(I, { ...exportInput, confirm_replace: 'yes' })).toBe(false);
    expect(ok(I, { ...exportInput, workflow_override: 5 })).toBe(false);
  });

  it('AC-18: CiExportInput triggers are 1 to 3 values of opened|synchronize|reopened', () => {
    const I = schema('CiExportInput');
    // At least one trigger is required.
    expect(ok(I, { ...exportInput, triggers: [] })).toBe(false);
    // Only the three pull_request actions are allowed.
    expect(ok(I, { ...exportInput, triggers: ['issue_comment'] })).toBe(false);
    expect(ok(I, { ...exportInput, triggers: ['opened', 'issue_comment'] })).toBe(false);
    expect(ok(I, { ...exportInput, triggers: ['reopened'] })).toBe(true);
    expect(ok(I, { ...exportInput, triggers: ['opened', 'synchronize', 'reopened'] })).toBe(true);
  });

  it('AC-24: CiExportInput action accepts open_pr and zip and rejects files', () => {
    const I = schema('CiExportInput');
    expect(I.parse({ ...exportInput, action: 'zip' }).action).toBe('zip');
    expect(I.parse({ ...exportInput, action: 'open_pr' }).action).toBe('open_pr');
    // `files` was the old preview action; Preview now has its own request (CiFilesRequest).
    expect(ok(I, { ...exportInput, action: 'files' })).toBe(false);
  });

  it('E-2: CiFilesRequest is CiExportInput without action', () => {
    const R = schema('CiFilesRequest');
    // SPEC-05 Contracts: "the same fields without `action`".
    const parsed = R.parse({ ...exportInput, action: 'zip', base: 'develop', triggers: ['reopened'], post_as: 'none' });
    expect(parsed).not.toHaveProperty('action');
    expect(parsed).toMatchObject({ repo: 'octo/demo', target: 'gha', base: 'develop', triggers: ['reopened'], post_as: 'none' });
    // Same defaults and the same trigger rule as the install input.
    expect(R.parse(exportInput).triggers).toEqual(['opened', 'synchronize']);
    expect(ok(R, { ...exportInput, triggers: [] })).toBe(false);
    expect(ok(R, {})).toBe(false);
  });

  it('E-2: CiFilesResponse carries the files and the runner file sizes', () => {
    const R = schema('CiFilesResponse');
    const body = {
      files: [{ path: '.devdigest/agents/a.yaml', contents: 'name: a', editable: true }, { path: '.devdigest/memory.jsonl', contents: '' }],
      runner_files: [{ path: '.devdigest/runner/index.js', size_bytes: 1024 }],
    };
    const parsed = R.parse(body);
    expect(parsed.files).toHaveLength(2);
    // CiFile keeps its editable default.
    expect(parsed.files[1].editable).toBe(true);
    expect(parsed.runner_files).toEqual([{ path: '.devdigest/runner/index.js', size_bytes: 1024 }]);
    expect(ok(R, { files: body.files })).toBe(false);
    expect(ok(R, { runner_files: body.runner_files })).toBe(false);
    expect(ok(R, { ...body, runner_files: [{ path: 'p' }] })).toBe(false);
  });

  it('AC-22: CiInstallationStatus is exactly pr_open|merged|closed|failed|replaced', () => {
    const S = schema('CiInstallationStatus') as unknown as { options: string[] } & Schema;
    expect([...S.options].sort()).toEqual(['closed', 'failed', 'merged', 'pr_open', 'replaced']);
    expect(ok(S, 'pending')).toBe(false);
    expect(ok(S, 'running')).toBe(false);
  });

  it('AC-22: CiInstallation records status, workflow version, ids, PR, branch, options and agent snapshot', () => {
    const C = schema('CiInstallation');
    expect(C.parse(installation)).toEqual(installation);
    // error and last_synced_at are the nullable fields named by the contract; they also take a value.
    const withValues = { ...installation, status: 'failed', error: 'PR creation failed', last_synced_at: NOW };
    expect(C.parse(withValues)).toEqual(withValues);
    // Every recorded field is required, so a half-written row cannot leave the module.
    for (const key of ['status', 'workflow_version', 'repo_github_id', 'agent_slug', 'branch', 'post_as', 'triggers', 'fail_on', 'agent_version']) {
      const { [key]: _omit, ...rest } = installation as Record<string, unknown>;
      expect(ok(C, rest), `${key} is required`).toBe(false);
    }
    expect(ok(C, { ...installation, status: 'unknown' })).toBe(false);
    expect(ok(C, { ...installation, workflow_version: 1.5 })).toBe(false);
    expect(ok(C, { ...installation, repo_github_id: 'abc' })).toBe(false);
  });

  it('E-4: CiExport allows installation null for a zip and a full installation for a PR', () => {
    const E = schema('CiExport');
    const files = [{ path: '.github/workflows/devdigest-review.yml', contents: 'name: DevDigest Review', editable: true }];
    const zip = E.parse({ installation: null, files, pr_url: null });
    expect(zip.installation).toBeNull();
    expect(zip.pr_url).toBeNull();
    const pr = E.parse({ installation, files, pr_url: installation.pr_url });
    expect(pr.installation.status).toBe('pr_open');
    expect(pr.pr_url).toBe('https://github.com/octo/demo/pull/7');
    // The installation key stays required: null is a value, absence is not.
    expect(ok(E, { files, pr_url: null })).toBe(false);
  });

  it('AC-28: CiResultArtifact v2 succeeded sample parses with identity, results and findings', () => {
    const A = schema('CiResultArtifact');
    const parsed = A.parse(succeeded);
    expect(parsed.schema_version).toBe(2);
    expect(parsed.status).toBe('succeeded');
    expect(parsed.commit_sha).toBe('a'.repeat(40));
    expect(parsed.run_id).toBe(9876543210);
    expect(parsed.runner_version).toBe('0.1.0');
    expect(parsed.dependencies).toEqual({ runner: '0.1.0', node: '22.1.0', 'reviewer-core': '0.3.0' });
    expect(parsed.findings).toHaveLength(1);
    expect(parsed.findings[0].title).toBe('Null deref');
    expect(parsed.findings_truncated).toBe(false);
    // A failed post is recorded in post_error without changing the status.
    expect(A.parse({ ...succeeded, post_error: 'Resource not accessible by integration' }).post_error).toBe('Resource not accessible by integration');
    // Status is one of the two named values.
    expect(ok(A, { ...succeeded, status: 'done' })).toBe(false);
  });

  it('AC-28: CiResultArtifact accepts only schema_version 2', () => {
    const A = schema('CiResultArtifact');
    // The old v1 artifact must not be accepted by the v2 reader.
    expect(ok(A, { ...succeeded, schema_version: 1 })).toBe(false);
    expect(ok(A, { ...succeeded, schema_version: 3 })).toBe(false);
    const { schema_version: _sv, ...missing } = succeeded;
    expect(ok(A, missing)).toBe(false);
    expect(ok(A, { ...succeeded, schema_version: 2 })).toBe(true);
  });

  it('AC-29: CiResultArtifact failed sample parses with nulls and no findings', () => {
    const A = schema('CiResultArtifact');
    const parsed = A.parse(failed);
    expect(parsed.status).toBe('failed');
    expect(parsed.error).toBe('Manifest .devdigest/agents/ holds 2 files');
    expect(parsed.findings).toEqual([]);
    for (const key of ['repo_id', 'pr_number', 'commit_sha', 'run_id', 'run_attempt', 'agent', 'agent_slug', 'agent_version', 'provider', 'model', 'dependencies', 'verdict', 'score', 'blockers', 'gate_triggered', 'tokens_in', 'tokens_out', 'cost_usd']) {
      expect(parsed[key], `${key} stays null`).toBeNull();
    }
  });

  it('AC-29: CiResultArtifact error and post_error hold at most 500 characters', () => {
    const A = schema('CiResultArtifact');
    // Boundary pairs: 500 passes, 501 fails, so the cap (and not another field) is what rejects.
    expect(ok(A, { ...failed, error: str(500) })).toBe(true);
    expect(ok(A, { ...failed, error: str(501) })).toBe(false);
    expect(ok(A, { ...succeeded, post_error: str(500) })).toBe(true);
    expect(ok(A, { ...succeeded, post_error: str(501) })).toBe(false);
  });

  it('AC-32: CiResultArtifact holds at most 100 findings and caps the finding texts', () => {
    const A = schema('CiResultArtifact');
    const many = (n: number) => ({ ...succeeded, findings_count: n, warning: n, findings: Array(n).fill(artFinding) });
    expect(ok(A, many(100))).toBe(true);
    expect(ok(A, many(101))).toBe(false);
    // The truncation flag is carried next to the first 100 findings.
    expect(A.parse({ ...many(100), findings_truncated: true }).findings_truncated).toBe(true);
    // Title 300, rationale 4000, suggestion 4000 (each: at the limit passes, one over fails).
    const withFinding = (patch: Record<string, unknown>) => ({ ...succeeded, findings: [{ ...artFinding, ...patch }] });
    expect(ok(A, withFinding({ title: str(300) }))).toBe(true);
    expect(ok(A, withFinding({ title: str(301) }))).toBe(false);
    expect(ok(A, withFinding({ rationale: str(4000) }))).toBe(true);
    expect(ok(A, withFinding({ rationale: str(4001) }))).toBe(false);
    expect(ok(A, withFinding({ suggestion: str(4000) }))).toBe(true);
    expect(ok(A, withFinding({ suggestion: str(4001) }))).toBe(false);
    expect(ok(A, withFinding({ severity: 'BLOCKER' }))).toBe(false);
  });

  it('SR-3 / AC-17: CiExportInput.workflow_override holds at most 65536 characters', () => {
    const I = schema('CiExportInput');
    expect(ok(I, { ...exportInput, workflow_override: str(65536) })).toBe(true);
    expect(ok(I, { ...exportInput, workflow_override: str(65537) })).toBe(false);
  });

  it('SR-4 / AC-32: CiArtifactFinding category holds 100 and file 1024 characters', () => {
    const A = schema('CiResultArtifact');
    const withFinding = (patch: Record<string, unknown>) => ({ ...succeeded, findings: [{ ...artFinding, ...patch }] });
    expect(ok(A, withFinding({ category: str(100) }))).toBe(true);
    expect(ok(A, withFinding({ category: str(101) }))).toBe(false);
    expect(ok(A, withFinding({ file: str(1024) }))).toBe(true);
    expect(ok(A, withFinding({ file: str(1025) }))).toBe(false);
  });

  it.each([
    ['repo', 200],
    ['agent', 200],
    ['model', 200],
    ['agent_slug', 100],
    ['commit_sha', 64],
    ['runner_version', 64],
  ])('SR-4 / AC-39: CiResultArtifact.%s holds at most %i characters', (field, cap) => {
    const A = schema('CiResultArtifact');
    expect(ok(A, { ...succeeded, [field]: str(cap) })).toBe(true);
    expect(ok(A, { ...succeeded, [field]: str(cap + 1) })).toBe(false);
  });

  it('SR-4 / AC-39: CiResultArtifact.dependencies holds 50 entries, keys of 214 and values of 64 characters', () => {
    const A = schema('CiResultArtifact');
    const entries = (n: number) => Object.fromEntries(Array.from({ length: n }, (_, i) => [`dep-${i}`, '1.0.0']));
    expect(ok(A, { ...succeeded, dependencies: entries(50) })).toBe(true);
    expect(ok(A, { ...succeeded, dependencies: entries(51) })).toBe(false);
    expect(ok(A, { ...succeeded, dependencies: { [str(214)]: '1' } })).toBe(true);
    expect(ok(A, { ...succeeded, dependencies: { [str(215)]: '1' } })).toBe(false);
    expect(ok(A, { ...succeeded, dependencies: { runner: str(64) } })).toBe(true);
    expect(ok(A, { ...succeeded, dependencies: { runner: str(65) } })).toBe(false);
  });

  it('SR-4 / AC-39: CiRunDetail.dependencies mirrors the 50 entry, 214 key and 64 value caps', () => {
    const D = schema('CiRunDetail');
    const entries = (n: number) => Object.fromEntries(Array.from({ length: n }, (_, i) => [`dep-${i}`, '1.0.0']));
    expect(ok(D, { ...runDetail, dependencies: entries(50) })).toBe(true);
    expect(ok(D, { ...runDetail, dependencies: entries(51) })).toBe(false);
    expect(ok(D, { ...runDetail, dependencies: { [str(214)]: '1' } })).toBe(true);
    expect(ok(D, { ...runDetail, dependencies: { [str(215)]: '1' } })).toBe(false);
    expect(ok(D, { ...runDetail, dependencies: { runner: str(64) } })).toBe(true);
    expect(ok(D, { ...runDetail, dependencies: { runner: str(65) } })).toBe(false);
  });

  it('AC-54: CiRun status is only succeeded|no_findings|failed', () => {
    const R = schema('CiRun');
    for (const status of ['succeeded', 'no_findings', 'failed']) expect(R.parse({ ...runRow, status }).status).toBe(status);
    // `running` is gone (CI rows are never running) and the stored `done` is not a derived status.
    expect(ok(R, { ...runRow, status: 'running' })).toBe(false);
    expect(ok(R, { ...runRow, status: 'done' })).toBe(false);
    expect(ok(R, { ...runRow, status: null })).toBe(false);
  });

  it('AC-53: CiRun carries the list-row fields and nulls where the spec names them', () => {
    const R = schema('CiRun');
    expect(R.parse(runRow)).toEqual(runRow);
    // Nullable per SPEC-05 Contracts: installation, agent, PR id, PR title, verdict, job URL.
    // AC-54: a failed run shows "—" for unknown duration, cost and findings.
    const sparse = {
      ...runRow, status: 'failed', ci_installation_id: null, agent_id: null, pr_id: null, pr_title: null, verdict: null,
      job_url: null, duration_ms: null, cost_usd: null, findings_count: null,
    };
    const parsed = R.parse(sparse);
    for (const key of ['ci_installation_id', 'agent_id', 'pr_id', 'pr_title', 'verdict', 'job_url', 'duration_ms', 'cost_usd', 'findings_count']) {
      expect(parsed[key], `${key} stays null`).toBeNull();
    }
    expect(ok(R, { ...runRow, verdict: 'approve' })).toBe(true);
    expect(ok(R, { ...runRow, verdict: 'merge' })).toBe(false);
  });

  it('AC-45 / AC-50: CiRun accepts pr_number null (the UI shows "—") but still an integer', () => {
    const R = schema('CiRun');
    expect(R.parse({ ...runRow, pr_number: null }).pr_number).toBeNull();
    expect(R.parse({ ...runRow, pr_number: 7 }).pr_number).toBe(7);
    expect(ok(R, { ...runRow, pr_number: 7.5 })).toBe(false);
    expect(ok(R, { ...runRow, pr_number: '7' })).toBe(false);
    const { pr_number: _omit, ...without } = runRow as Record<string, unknown>;
    expect(ok(R, without)).toBe(false);
  });

  it('AC-53: CiRunsPage holds at most 50 rows and a nullable next cursor', () => {
    const P = schema('CiRunsPage');
    const rows = (n: number) => Array.from({ length: n }, (_, i) => ({ ...runRow, id: `run-${i}` }));
    expect(P.parse({ rows: rows(50), next_cursor: 'cursor-1' }).rows).toHaveLength(50);
    expect(ok(P, { rows: rows(51), next_cursor: null })).toBe(false);
    // Empty page, no older rows.
    expect(P.parse({ rows: [], next_cursor: null }).next_cursor).toBeNull();
    expect(ok(P, { rows: rows(1) })).toBe(false);
    expect(ok(P, { rows: rows(1), next_cursor: 5 })).toBe(false);
  });

  it('AC-59: CiRunDetail adds dependencies, digest status, error and findings with attribution', () => {
    const D = schema('CiRunDetail');
    const parsed = D.parse(runDetail);
    expect(parsed.id).toBe('run-1');
    expect(parsed.digest_status).toBe('matched');
    expect(parsed.dependencies).toEqual({ runner: '0.1.0', node: '22.1.0', 'reviewer-core': '0.3.0' });
    expect(parsed.error).toBeNull();
    // AC-41: every finding is attributed to the CI run.
    expect(parsed.findings[0].attribution).toEqual(attribution);
    expect(parsed.findings[0].attribution.source).toBe('ci');
    expect(parsed.findings[0].attribution.multi_run_id).toBeNull();
    // A failed run: error text, no findings, digest unavailable.
    const bad = D.parse({ ...runDetail, status: 'failed', error: 'Model call failed', digest_status: 'unavailable', findings: [], dependencies: {} });
    expect(bad.error).toBe('Model call failed');
    expect(bad.findings).toEqual([]);
    expect(bad.digest_status).toBe('unavailable');
    expect(ok(D, { ...runDetail, digest_status: 'verified' })).toBe(false);
  });

  it('AC-41: CiRunDetail findings need a valid FindingAttribution', () => {
    const D = schema('CiRunDetail');
    const { attribution: _a, ...noAttribution } = detailFinding;
    expect(ok(D, { ...runDetail, findings: [noAttribution] })).toBe(false);
    expect(ok(D, { ...runDetail, findings: [{ ...detailFinding, attribution: { ...attribution, source: 'cloud' } }] })).toBe(false);
    expect(ok(D, { ...runDetail, findings: [{ ...detailFinding, attribution: { ...attribution, agent_id: null, agent_version: null } }] })).toBe(true);
    // The detail extends CiRun, so a bad run field still fails.
    expect(ok(D, { ...runDetail, status: 'running' })).toBe(false);
  });

  it('AC-51: CiRefreshResult carries counts, rejects with reasons and per-repository errors', () => {
    const R = schema('CiRefreshResult');
    const body = {
      repos_checked: 2, stored: 3, skipped: 4, rejected: 1,
      rejects: [{ repo: 'octo/demo', actions_run_id: 9876543210, reason: 'artifact expired' }],
      errors: [{ repo: 'octo/other', message: 'GitHub answered 403; the token may lack the Actions read permission' }],
    };
    const parsed = R.parse(body);
    expect(parsed).toEqual(body);
    expect(R.parse({ repos_checked: 0, stored: 0, skipped: 0, rejected: 0, rejects: [], errors: [] }).errors).toEqual([]);
    for (const key of Object.keys(body)) {
      const { [key]: _omit, ...rest } = body as Record<string, unknown>;
      expect(ok(R, rest), `${key} is required`).toBe(false);
    }
    expect(ok(R, { ...body, stored: 1.5 })).toBe(false);
    expect(ok(R, { ...body, rejects: [{ repo: 'octo/demo', actions_run_id: 1 }] })).toBe(false);
    expect(ok(R, { ...body, errors: [{ repo: 'octo/other' }] })).toBe(false);
  });
});
