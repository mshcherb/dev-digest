import { z } from 'zod';
import { Verdict, Finding, Severity } from './findings.js';
import { FindingAttribution } from './observability.js';
import { EvalRun, EvalOwnerKind, Conformance, Provider, CiFailOn } from './knowledge.js';

/**
 * A4 — Eval / CI / Compose / Conformance API contracts (L06).
 *
 * These EXTEND the barrel; they do not modify existing contract files. The base
 * `EvalRun`, `EvalCase`, `EvalOwnerKind`, `Conformance` live in `knowledge.ts`;
 * here we add the *API-facing* request/response shapes (records persisted in
 * `eval_runs`, `composed_reviews`, `ci_installations`, `ci_runs`,
 * `conformance_checks`) plus the eval-dashboard aggregate.
 */

// ===========================================================================
// Eval — case input + persisted run record + dashboard
// ===========================================================================

/** Create/update payload for an eval case (id + owner resolved by the route). */
export const EvalCaseInput = z.object({
  owner_kind: EvalOwnerKind,
  owner_id: z.string(),
  name: z.string().min(1),
  input_diff: z.string().default(''),
  input_files: z.unknown().nullish(),
  input_meta: z.unknown().nullish(),
  expected_output: z.unknown(),
  notes: z.string().nullish(),
});
export type EvalCaseInput = z.infer<typeof EvalCaseInput>;

/** A persisted eval run row (one execution of a case), returned by the API. */
export const EvalRunRecord = z.object({
  id: z.string(),
  case_id: z.string(),
  case_name: z.string().nullish(),
  ran_at: z.string(),
  actual_output: z.unknown(),
  pass: z.boolean().nullable(),
  recall: z.number().nullable(),
  precision: z.number().nullable(),
  citation_accuracy: z.number().nullable(),
  duration_ms: z.number().int().nullable(),
  cost_usd: z.number().nullable(),
});
export type EvalRunRecord = z.infer<typeof EvalRunRecord>;

/** Result of running a single case: the metrics (EvalRun) + the persisted row id. */
export const EvalRunResult = z.object({
  run_id: z.string(),
  case_id: z.string(),
  result: EvalRun,
});
export type EvalRunResult = z.infer<typeof EvalRunResult>;

/** One point on the dashboard trend (per run, chronological). */
export const EvalTrendPoint = z.object({
  ran_at: z.string(),
  recall: z.number(),
  precision: z.number(),
  citation_accuracy: z.number(),
  pass_rate: z.number(),
  cost_usd: z.number().nullable(),
});
export type EvalTrendPoint = z.infer<typeof EvalTrendPoint>;

/** Aggregate dashboard for an owner (agent/skill) or the whole workspace. */
export const EvalDashboard = z.object({
  owner_kind: EvalOwnerKind.nullable(),
  owner_id: z.string().nullable(),
  cases_total: z.number().int(),
  current: z.object({
    recall: z.number(),
    precision: z.number(),
    citation_accuracy: z.number(),
    traces_passed: z.number().int(),
    traces_total: z.number().int(),
    cost_usd: z.number().nullable(),
  }),
  delta: z.object({
    recall: z.number(),
    precision: z.number(),
    citation_accuracy: z.number(),
  }),
  trend: z.array(EvalTrendPoint),
  recent_runs: z.array(EvalRunRecord),
  alert: z.string().nullable(),
});
export type EvalDashboard = z.infer<typeof EvalDashboard>;

// ===========================================================================
// Compose Review
// ===========================================================================

export const ComposeReviewInput = z.object({
  /** Finding ids to fold into the draft (optional — body may be hand-written). */
  finding_ids: z.array(z.string()).default([]),
  /** Editable markdown body. If omitted, the server composes one from findings. */
  body: z.string().nullish(),
  verdict: Verdict.default('comment'),
  /** When true, attach selected findings as inline comments (path+line+body). */
  inline_comments: z.boolean().default(false),
});
export type ComposeReviewInput = z.infer<typeof ComposeReviewInput>;
/** Caller-facing input type — `.default()` fields stay optional (web hooks). */
export type ComposeReviewInputBody = z.input<typeof ComposeReviewInput>;

/** A persisted composed review (mirrors the `composed_reviews` row). */
export const ComposedReview = z.object({
  id: z.string(),
  pr_id: z.string(),
  body: z.string(),
  verdict: Verdict.nullable(),
  posted_at: z.string().nullable(),
  github_review_id: z.string().nullable(),
});
export type ComposedReview = z.infer<typeof ComposedReview>;

/** A preview (no GitHub side-effect) of what would be posted. */
export const ComposeReviewPreview = z.object({
  body: z.string(),
  verdict: Verdict,
  inline_comments: z.array(
    z.object({ path: z.string(), line: z.number().int(), body: z.string() }),
  ),
});
export type ComposeReviewPreview = z.infer<typeof ComposeReviewPreview>;

// ===========================================================================
// Export-to-CI + CI Runs
// ===========================================================================

export const CiTarget = z.enum(['gha', 'circle', 'jenkins', 'cli']);
export type CiTarget = z.infer<typeof CiTarget>;

/** One generated file in the CI bundle (path + editable contents). */
export const CiFile = z.object({
  path: z.string(),
  contents: z.string(),
  editable: z.boolean().default(true),
});
export type CiFile = z.infer<typeof CiFile>;

/**
 * AgentManifest — the agent contract shared by the studio and the CI runner.
 *
 * The studio (`CiService.agentYaml`) WRITES this shape to
 * `.devdigest/agents/<slug>.yaml`; the agent-runner READS it. Keeping one Zod
 * schema for both ends guarantees the formats never drift. `skills` are slugs
 * resolved to `.devdigest/skills/<slug>.md`.
 */
export const AgentManifest = z.object({
  name: z.string().min(1),
  /** File-name-safe identifier; the manifest lives at `.devdigest/agents/<slug>.yaml`. */
  slug: z.string().regex(/^[a-z0-9][a-z0-9-]*$/),
  /** Agent version snapshot at export time (>= 1). */
  version: z.number().int().min(1),
  provider: Provider.default('openrouter'),
  model: z.string().min(1),
  system_prompt: z.string(),
  // Tolerate both a missing key and an explicit `null` (YAML `skills:` with no
  // value parses to null, which `.default([])` does NOT catch) — normalize both
  // to an empty array so manifests without skills validate cleanly.
  skills: z
    .array(z.string())
    .nullish()
    .transform((v) => v ?? []),
  strategy: z.enum(['auto', 'single-pass', 'map-reduce']).default('auto'),
  // CI gate policy (see CiFailOn) — when the posted review should BLOCK
  // (REQUEST_CHANGES + fail the check) vs just comment. Default: block on critical.
  ci_fail_on: CiFailOn.default('critical'),
});
export type AgentManifest = z.infer<typeof AgentManifest>;
/** Caller-facing input type — `.default()` fields stay optional. */
export type AgentManifestInput = z.input<typeof AgentManifest>;

/** The `pull_request` activity types a workflow can trigger on (AC-18). */
export const CiTrigger = z.enum(['opened', 'synchronize', 'reopened']);
export type CiTrigger = z.infer<typeof CiTrigger>;

export const CiPostAs = z.enum(['github_review', 'pr_comment', 'none']);
export type CiPostAs = z.infer<typeof CiPostAs>;

/** Request body for `POST /agents/:id/export-ci`. */
export const CiExportInput = z.object({
  repo: z.string().min(1), // "owner/name"
  // Only GitHub Actions is supported; any other value is a 400 `ci_target_unsupported` from the route.
  target: z.literal('gha').default('gha'),
  /** "open_pr" opens a PR with the files; "zip" returns them as an archive. */
  action: z.enum(['open_pr', 'zip']).default('open_pr'),
  post_as: CiPostAs.default('github_review'),
  triggers: z.array(CiTrigger).min(1).max(3).default(['opened', 'synchronize']),
  /** Omitted → the repository default branch (resolved by the server). */
  base: z.string().min(1).optional(),
  /** Edited workflow text from the wizard preview; validated server-side. */
  workflow_override: z.string().max(65536).optional(),
  /** Confirms replacing an existing DevDigest installation on the repo. */
  confirm_replace: z.boolean().optional(),
});
export type CiExportInput = z.infer<typeof CiExportInput>;
/** Caller-facing input type — `.default()` fields stay optional (web hooks). */
export type CiExportInputBody = z.input<typeof CiExportInput>;

/** `POST /agents/:id/ci-files` — the same fields without `action`. */
export const CiFilesRequest = CiExportInput.omit({ action: true });
export type CiFilesRequest = z.infer<typeof CiFilesRequest>;
export type CiFilesRequestBody = z.input<typeof CiFilesRequest>;

/** Preview response: generated files plus the sizes of the bundled runner files. */
export const CiFilesResponse = z.object({
  files: z.array(CiFile),
  runner_files: z.array(z.object({ path: z.string(), size_bytes: z.number().int() })),
});
export type CiFilesResponse = z.infer<typeof CiFilesResponse>;

export const CiInstallationStatus = z.enum(['pr_open', 'merged', 'closed', 'failed', 'replaced']);
export type CiInstallationStatus = z.infer<typeof CiInstallationStatus>;

/** A persisted CI installation (mirrors `ci_installations`). */
export const CiInstallation = z.object({
  id: z.string(),
  agent_id: z.string(),
  repo: z.string(),
  target_type: CiTarget,
  installed_at: z.string(),
  status: CiInstallationStatus,
  workflow_version: z.number().int(),
  repo_github_id: z.number().int(),
  agent_slug: z.string(),
  // A failed installation has no PR (AC-97).
  pr_url: z.string().nullable(),
  pr_number: z.number().int().nullable(),
  branch: z.string(),
  post_as: CiPostAs,
  triggers: z.array(CiTrigger),
  fail_on: CiFailOn,
  agent_version: z.number().int(),
  error: z.string().nullable(),
  last_synced_at: z.string().nullable(),
});
export type CiInstallation = z.infer<typeof CiInstallation>;

/** Response of `POST /agents/:id/export-ci` (`installation` is null for a zip). */
export const CiExport = z.object({
  installation: CiInstallation.nullable(),
  files: z.array(CiFile),
  pr_url: z.string().nullable(),
});
export type CiExport = z.infer<typeof CiExport>;

/** Derived status of an ingested CI run; CI rows are never "running". */
export const CiRunStatus = z.enum(['succeeded', 'no_findings', 'failed']);
export type CiRunStatus = z.infer<typeof CiRunStatus>;

/** A CI run row (mirrors the CI-sourced `agent_runs`) — ingested from GitHub Actions artifacts. */
export const CiRun = z.object({
  id: z.string(),
  ci_installation_id: z.string().nullable(),
  agent_id: z.string().nullable(),
  agent_name: z.string(),
  agent_version: z.number().int().nullable(),
  repo: z.string(),
  pr_number: z.number().int().nullable(),
  pr_id: z.string().nullable(),
  pr_title: z.string().nullable(),
  commit_sha: z.string(),
  status: CiRunStatus,
  verdict: Verdict.nullable(),
  score: z.number().int().nullable(),
  blockers: z.number().int().nullable(),
  critical: z.number().int(),
  warning: z.number().int(),
  suggestion: z.number().int(),
  findings_count: z.number().int().nullable(),
  tokens_in: z.number().int().nullable(),
  tokens_out: z.number().int().nullable(),
  cost_usd: z.number().nullable(),
  duration_ms: z.number().int().nullable(),
  ran_at: z.string(),
  actions_run_id: z.number().int(),
  actions_run_attempt: z.number().int(),
  job_url: z.string().nullable(),
  runner_version: z.string(),
  model: z.string(),
});
export type CiRun = z.infer<typeof CiRun>;

/** `GET /ci/runs` page (at most 50 rows, newest first). */
export const CiRunsPage = z.object({
  rows: z.array(CiRun).max(50),
  next_cursor: z.string().nullable(),
});
export type CiRunsPage = z.infer<typeof CiRunsPage>;

/**
 * Dependency versions reported by the runner: at most 50 entries, keys up to 214 characters
 * (the npm package-name limit), values up to 64. Untrusted on ingest.
 */
export const CiDependencies = z
  .record(z.string().max(214), z.string().max(64))
  .refine((o) => Object.keys(o).length <= 50, { message: 'at most 50 dependencies' });
export type CiDependencies = z.infer<typeof CiDependencies>;

/** `GET /ci/runs/:id` — a run plus what the detail drawer shows. */
export const CiRunDetail = CiRun.extend({
  dependencies: CiDependencies.nullable(),
  digest_status: z.enum(['matched', 'unavailable']),
  error: z.string().nullable(),
  findings: z.array(
    z.object({
      id: z.string(),
      severity: Severity,
      category: z.string().max(100),
      title: z.string(),
      file: z.string().max(1024),
      start_line: z.number().int(),
      end_line: z.number().int(),
      confidence: z.number(),
      rationale: z.string(),
      suggestion: z.string().nullable(),
      attribution: FindingAttribution,
    }),
  ),
});
export type CiRunDetail = z.infer<typeof CiRunDetail>;

/** Result of `POST /ci/refresh`. `rejects[]` also lists runs skipped as "artifact expired". */
export const CiRefreshResult = z.object({
  repos_checked: z.number().int(),
  stored: z.number().int(),
  skipped: z.number().int(),
  rejected: z.number().int(),
  rejects: z.array(z.object({ repo: z.string(), actions_run_id: z.number().int(), reason: z.string() })),
  errors: z.array(z.object({ repo: z.string(), message: z.string() })),
});
export type CiRefreshResult = z.infer<typeof CiRefreshResult>;

/** One finding in the CI artifact; texts are capped so the artifact stays small. */
export const CiArtifactFinding = z.object({
  severity: Severity,
  category: z.string().max(100),
  title: z.string().max(300),
  file: z.string().max(1024),
  start_line: z.number().int().min(0),
  end_line: z.number().int().min(0),
  confidence: z.number(),
  rationale: z.string().max(4000),
  suggestion: z.string().max(4000).nullable(),
});
export type CiArtifactFinding = z.infer<typeof CiArtifactFinding>;

/**
 * The artifact uploaded by the CI action (`devdigest-result.json`), schema v2.
 * Ingested back on refresh. A failed run cannot resolve every field, so those
 * are nullable.
 */
export const CiResultArtifact = z.object({
  schema_version: z.literal(2),
  status: z.enum(['succeeded', 'failed']),
  error: z.string().max(500).nullable(),
  post_error: z.string().max(500).nullable(),
  repo: z.string().max(200),
  repo_id: z.number().int().nullable(),
  pr_number: z.number().int().nullable(),
  commit_sha: z.string().max(64).nullable(),
  run_id: z.number().int().nullable(),
  run_attempt: z.number().int().nullable(),
  agent: z.string().max(200).nullable(),
  agent_slug: z.string().max(100).nullable(),
  agent_version: z.number().int().nullable(),
  provider: Provider.nullable(),
  model: z.string().max(200).nullable(),
  runner_version: z.string().max(64),
  dependencies: CiDependencies.nullable(),
  verdict: Verdict.nullable(),
  score: z.number().int().nullable(),
  blockers: z.number().int().nullable(),
  gate_triggered: z.boolean().nullable(),
  findings_count: z.number().int(),
  critical: z.number().int(),
  warning: z.number().int(),
  suggestion: z.number().int(),
  tokens_in: z.number().int().nullable(),
  tokens_out: z.number().int().nullable(),
  cost_usd: z.number().nullable(),
  duration_ms: z.number().int().nullable(),
  findings: z.array(CiArtifactFinding).max(100),
  findings_truncated: z.boolean(),
});
export type CiResultArtifact = z.infer<typeof CiResultArtifact>;

// ===========================================================================
// Conformance (PRD ↔ PR) — API record (the analysis shape is `Conformance`)
// ===========================================================================

/** Request body for `POST /pulls/:id/conformance`. */
export const ConformanceInput = z.object({
  /** Spec path/id to compare against; if omitted, the first available spec. */
  spec: z.string().nullish(),
  provider: z.enum(['openai', 'anthropic', 'openrouter']).nullish(),
  model: z.string().nullish(),
});
export type ConformanceInput = z.infer<typeof ConformanceInput>;

/** A persisted conformance check (mirrors `conformance_checks` + the report). */
export const ConformanceReport = z.object({
  id: z.string(),
  pr_id: z.string(),
  report: Conformance,
});
export type ConformanceReport = z.infer<typeof ConformanceReport>;

// ===========================================================================
// Hooks (Secret-Leak + Phantom-API detectors) — emit grounding-exempt findings
// ===========================================================================

export const HookKind = z.enum(['secret_leak', 'phantom']);
export type HookKind = z.infer<typeof HookKind>;

/** Result of running the built-in detectors over a PR. */
export const HookScanResult = z.object({
  pr_id: z.string(),
  review_id: z.string().nullable(),
  findings: z.array(Finding),
});
export type HookScanResult = z.infer<typeof HookScanResult>;
