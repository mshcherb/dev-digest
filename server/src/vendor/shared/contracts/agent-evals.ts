import { z } from 'zod';

/**
 * Eval pipeline for product review agents (SPEC-03). Every name starts with `AgentEval`
 * so none collides with the older `Eval*` shapes in `knowledge.ts` and `eval-ci.ts`.
 *
 * Line values stay loose (nullable ints): the server domain names the bad expectation
 * (`details.expectation`), which a generic zod error could not do.
 */

export const AgentEvalKind = z.enum(['must_find', 'must_not_flag']);
export type AgentEvalKind = z.infer<typeof AgentEvalKind>;

export const AgentEvalCaseState = z.enum(['draft', 'confirmed']);
export type AgentEvalCaseState = z.infer<typeof AgentEvalCaseState>;

export const AgentEvalDiffSource = z.enum(['clone', 'stored_patches']);
export type AgentEvalDiffSource = z.infer<typeof AgentEvalDiffSource>;

export const AgentEvalDecision = z.enum(['accepted', 'dismissed']);
export type AgentEvalDecision = z.infer<typeof AgentEvalDecision>;

export const AgentEvalRunScope = z.enum(['full', 'single']);
export type AgentEvalRunScope = z.infer<typeof AgentEvalRunScope>;

export const AgentEvalRunStatus = z.enum(['running', 'completed', 'completed_with_errors', 'failed']);
export type AgentEvalRunStatus = z.infer<typeof AgentEvalRunStatus>;

export const AgentEvalFailReason = z.enum(['no_case_scored', 'interrupted', 'store_failed', 'internal']);
export type AgentEvalFailReason = z.infer<typeof AgentEvalFailReason>;

export const AgentEvalCaseStatus = z.enum(['pending', 'scored', 'error']);
export type AgentEvalCaseStatus = z.infer<typeof AgentEvalCaseStatus>;

export const AgentEvalErrorReason = z.enum([
  'provider_error',
  'timeout',
  'invalid_answer',
  'input_too_large',
  'interrupted',
  'internal',
]);
export type AgentEvalErrorReason = z.infer<typeof AgentEvalErrorReason>;

export const AgentEvalFindingLabel = z.enum(['matched', 'violation', 'duplicate', 'unlabelled']);
export type AgentEvalFindingLabel = z.infer<typeof AgentEvalFindingLabel>;

export const AgentEvalExpectationOutcome = z.enum(['matched', 'missed', 'clean', 'violated']);
export type AgentEvalExpectationOutcome = z.infer<typeof AgentEvalExpectationOutcome>;

// ---- Expectation and case ----
export const AgentEvalExpectation = z.object({
  file: z.string().min(1).max(1024),
  start_line: z.number().int().nullable(),
  end_line: z.number().int().nullable(),
  severity: z.string().nullable(),
  category: z.string().nullable(),
  title: z.string().nullable(),
});
export type AgentEvalExpectation = z.infer<typeof AgentEvalExpectation>;

const AgentEvalName = z.string().min(1).max(200);
const AgentEvalNote = z.string().max(4000);
const AgentEvalExpectations = z.array(AgentEvalExpectation).min(1).max(10);

export const AgentEvalCasePr = z.object({
  number: z.number().int().nullable(),
  title: z.string(),
  author: z.string().nullable(),
  body: z.string().nullable(),
});
export type AgentEvalCasePr = z.infer<typeof AgentEvalCasePr>;

export const AgentEvalProvenance = z.object({
  finding_id: z.string(),
  repo: z.string(),
  pr_number: z.number().int().nullable(),
  head_sha: z.string().nullable(),
  decision: AgentEvalDecision,
  diff_source: AgentEvalDiffSource,
});
export type AgentEvalProvenance = z.infer<typeof AgentEvalProvenance>;

export const AgentEvalCase = z.object({
  id: z.string(),
  agent_id: z.string(),
  name: z.string(),
  kind: AgentEvalKind,
  state: AgentEvalCaseState,
  note: z.string().nullable(),
  pr: AgentEvalCasePr,
  diff: z.string(),
  expectations: z.array(AgentEvalExpectation),
  provenance: AgentEvalProvenance.nullable(),
  content_hash: z.string(),
  created_at: z.string(),
  updated_at: z.string(),
});
export type AgentEvalCase = z.infer<typeof AgentEvalCase>;

/** Latest result of a case from any finished run; `passed`, `expected` and `got` are null for an error. */
export const AgentEvalLatestResult = z.object({
  run_id: z.string(),
  status: AgentEvalCaseStatus,
  error_reason: AgentEvalErrorReason.nullable(),
  passed: z.boolean().nullable(),
  expected: z.number().int().nullable(),
  got: z.number().int().nullable(),
  edited_since: z.boolean(),
  started_at: z.string(),
});
export type AgentEvalLatestResult = z.infer<typeof AgentEvalLatestResult>;

/** A list row: no diff and no PR body. */
export const AgentEvalCaseRow = AgentEvalCase.omit({ diff: true, pr: true }).extend({
  pr: AgentEvalCasePr.omit({ body: true }),
  latest: AgentEvalLatestResult.nullable(),
});
export type AgentEvalCaseRow = z.infer<typeof AgentEvalCaseRow>;

export const AgentEvalCaseList = z.object({
  cases: z.array(AgentEvalCaseRow),
  confirmed: z.number().int(),
  passing: z.number().int(),
});
export type AgentEvalCaseList = z.infer<typeof AgentEvalCaseList>;

// ---- Conversion from a finding ----
export const AgentEvalPreviewWarning = z.enum(['stored_patches', 'head_changed']);
export type AgentEvalPreviewWarning = z.infer<typeof AgentEvalPreviewWarning>;

export const AgentEvalCasePreview = z.object({
  finding_id: z.string(),
  agent: z.object({ id: z.string(), name: z.string() }),
  name: z.string(),
  kind: AgentEvalKind,
  state: AgentEvalCaseState,
  expectation: AgentEvalExpectation,
  pr: AgentEvalCasePr,
  diff: z.string(),
  diff_source: AgentEvalDiffSource,
  warnings: z.array(AgentEvalPreviewWarning),
});
export type AgentEvalCasePreview = z.infer<typeof AgentEvalCasePreview>;

/** Body of `POST /findings/:id/eval-case`: the server derives everything else. */
export const AgentEvalCaseFromFinding = z.object({
  name: AgentEvalName,
  expectations: AgentEvalExpectations,
});
export type AgentEvalCaseFromFinding = z.infer<typeof AgentEvalCaseFromFinding>;

/**
 * Pasted diff text. No upper bound here: the server measures the normalised text and answers
 * `eval_diff_too_large`; the request body limit of the server bounds the paste itself.
 */
const AgentEvalDiffText = z.string().min(1);
const AgentEvalPrTitle = z.string().max(500);
const AgentEvalPrBody = z.string().max(65_536);

export const AgentEvalCaseUpdate = z.object({
  name: AgentEvalName.optional(),
  note: AgentEvalNote.nullable().optional(),
  expectations: AgentEvalExpectations.optional(),
  diff: AgentEvalDiffText.optional(),
  pr_title: AgentEvalPrTitle.optional(),
  /** `null` clears the body; absent keeps it. */
  pr_body: AgentEvalPrBody.nullable().optional(),
});
export type AgentEvalCaseUpdate = z.infer<typeof AgentEvalCaseUpdate>;

/** Body of `POST /agents/:id/eval-cases`: a case written by hand (Case Editor). */
export const AgentEvalCaseCreate = z.object({
  name: AgentEvalName,
  kind: AgentEvalKind,
  diff: AgentEvalDiffText,
  pr_title: AgentEvalPrTitle.optional(),
  pr_body: AgentEvalPrBody.nullable().optional(),
  expectations: AgentEvalExpectations,
});
export type AgentEvalCaseCreate = z.infer<typeof AgentEvalCaseCreate>;

export const AgentEvalPrCases = z.object({
  cases: z.array(z.object({ finding_id: z.string(), case_id: z.string(), agent_id: z.string() })),
});
export type AgentEvalPrCases = z.infer<typeof AgentEvalPrCases>;

// ---- Metrics and runs ----
export const AgentEvalMetrics = z.object({
  recall: z.number().nullable(),
  precision: z.number().nullable(),
  grounding: z.number().nullable(),
  tp: z.number().int(),
  must_find_total: z.number().int(),
  fp: z.number().int(),
  kept: z.number().int(),
  dropped: z.number().int(),
  duplicates: z.number().int(),
  unlabelled: z.number().int(),
  passed: z.number().int(),
  scored: z.number().int(),
  errors: z.number().int(),
  total: z.number().int(),
});
export type AgentEvalMetrics = z.infer<typeof AgentEvalMetrics>;

/** `metrics` is null only while the run is `running`; a failed run has null ratios (AC-49). */
export const AgentEvalRunSummary = z.object({
  id: z.string(),
  agent_id: z.string(),
  agent_name: z.string(),
  agent_deleted: z.boolean(),
  agent_version: z.number().int(),
  fingerprint: z.string(),
  scope: AgentEvalRunScope,
  status: AgentEvalRunStatus,
  fail_reason: AgentEvalFailReason.nullable(),
  provider: z.string(),
  model: z.string(),
  strategy: z.string(),
  dataset_version: z.string(),
  case_count: z.number().int(),
  metrics: AgentEvalMetrics.nullable(),
  done: z.number().int(),
  tokens_in: z.number().int(),
  tokens_out: z.number().int(),
  cost_usd: z.number().nullable(),
  cost_complete: z.boolean(),
  duration_ms: z.number().int().nullable(),
  started_at: z.string(),
  finished_at: z.string().nullable(),
});
export type AgentEvalRunSummary = z.infer<typeof AgentEvalRunSummary>;

export const AgentEvalNewerFull = z.object({ id: z.string(), status: AgentEvalRunStatus });
export type AgentEvalNewerFull = z.infer<typeof AgentEvalNewerFull>;

/** `runs`: newest 50. `usable`: newest 30 usable runs; tiles use `usable[0]` and `usable[1]`, the trend uses all. */
export const AgentEvalRunList = z.object({
  runs: z.array(AgentEvalRunSummary),
  usable: z.array(AgentEvalRunSummary),
  newer_full: AgentEvalNewerFull.nullable(),
});
export type AgentEvalRunList = z.infer<typeof AgentEvalRunList>;

export const AgentEvalSnapshotSkill = z.object({
  id: z.string(),
  name: z.string(),
  version: z.number().int(),
  order: z.number().int(),
  text: z.string(),
});
export type AgentEvalSnapshotSkill = z.infer<typeof AgentEvalSnapshotSkill>;

export const AgentEvalRunSnapshot = z.object({
  system_prompt: z.string(),
  skills: z.array(AgentEvalSnapshotSkill),
});
export type AgentEvalRunSnapshot = z.infer<typeof AgentEvalRunSnapshot>;

export const AgentEvalResultFinding = z.object({
  file: z.string(),
  start_line: z.number().int(),
  end_line: z.number().int(),
  severity: z.string(),
  category: z.string(),
  title: z.string(),
  rationale: z.string(),
  suggestion: z.string().nullable(),
  confidence: z.number(),
});
export type AgentEvalResultFinding = z.infer<typeof AgentEvalResultFinding>;

export const AgentEvalKeptFinding = AgentEvalResultFinding.extend({
  label: AgentEvalFindingLabel,
  expectation_index: z.number().int().nullable(),
});
export type AgentEvalKeptFinding = z.infer<typeof AgentEvalKeptFinding>;

export const AgentEvalDroppedFinding = AgentEvalResultFinding.extend({ reason: z.string() });
export type AgentEvalDroppedFinding = z.infer<typeof AgentEvalDroppedFinding>;

/** `pr` and `diff` are null in the `view=progress` answer. */
export const AgentEvalCaseResult = z.object({
  case_id: z.string(),
  name: z.string(),
  kind: AgentEvalKind,
  position: z.number().int(),
  content_hash: z.string(),
  pr: AgentEvalCasePr.nullable(),
  diff: z.string().nullable(),
  expectations: z.array(AgentEvalExpectation.extend({ outcome: AgentEvalExpectationOutcome.nullable() })),
  status: AgentEvalCaseStatus,
  error_reason: AgentEvalErrorReason.nullable(),
  passed: z.boolean().nullable(),
  expected: z.number().int().nullable(),
  got: z.number().int().nullable(),
  kept: z.array(AgentEvalKeptFinding),
  dropped: z.array(AgentEvalDroppedFinding),
  duration_ms: z.number().int().nullable(),
  tokens_in: z.number().int(),
  tokens_out: z.number().int(),
  cost_usd: z.number().nullable(),
});
export type AgentEvalCaseResult = z.infer<typeof AgentEvalCaseResult>;

/** `snapshot` is null in the `view=progress` answer. */
export const AgentEvalRunDetail = AgentEvalRunSummary.extend({
  snapshot: AgentEvalRunSnapshot.nullable(),
  cases: z.array(AgentEvalCaseResult),
});
export type AgentEvalRunDetail = z.infer<typeof AgentEvalRunDetail>;

export const AgentEvalRunStart = z.object({ case_id: z.string().uuid().optional() });
export type AgentEvalRunStart = z.infer<typeof AgentEvalRunStart>;

export const AgentEvalRunStarted = z.object({ run_id: z.string() });
export type AgentEvalRunStarted = z.infer<typeof AgentEvalRunStarted>;

// ---- Comparison ----
export const AgentEvalComparisonWarning = z.enum([
  'dataset_differs',
  'old_has_errors',
  'new_has_errors',
  'no_shared_cases',
]);
export type AgentEvalComparisonWarning = z.infer<typeof AgentEvalComparisonWarning>;

export const AgentEvalDeltaReason = z.enum(['metric_null', 'cost_unknown', 'no_shared_cases']);
export type AgentEvalDeltaReason = z.infer<typeof AgentEvalDeltaReason>;

/** `delta` is null, with a reason, when either side is null or unknown (AC-60). */
export const AgentEvalDelta = z.object({
  old: z.number().nullable(),
  new: z.number().nullable(),
  delta: z.number().nullable(),
  reason: AgentEvalDeltaReason.nullable(),
});
export type AgentEvalDelta = z.infer<typeof AgentEvalDelta>;

const AgentEvalChange = z.object({ old: z.string(), new: z.string(), changed: z.boolean() });

export const AgentEvalSkillChange = z.object({
  id: z.string(),
  name: z.string(),
  change: z.enum(['added', 'removed', 'reordered', 'text_changed', 'reordered_and_changed']),
});
export type AgentEvalSkillChange = z.infer<typeof AgentEvalSkillChange>;

export const AgentEvalPromptDiffLine = z.object({
  kind: z.enum(['same', 'added', 'removed']),
  text: z.string(),
});
export type AgentEvalPromptDiffLine = z.infer<typeof AgentEvalPromptDiffLine>;

/** Whether a run's provider, model, system prompt and strategy can be saved as the agent's next version (AC-88). */
export const AgentEvalPromote = z.object({
  available: z.boolean(),
  reason: z.enum(['already_current', 'agent_deleted']).nullable(),
  /** The agent's version when the comparison was read (null: deleted). Send it as `expected_version` when saving. */
  agent_version: z.number().int().positive().nullable(),
  /** Names of the skills that differ between the run and the agent now; never skill text. */
  skills_not_restored: z.array(z.string()),
});
export type AgentEvalPromote = z.infer<typeof AgentEvalPromote>;

export const AgentEvalComparison = z.object({
  old: AgentEvalRunSummary,
  new: AgentEvalRunSummary,
  shared_cases: z.number().int(),
  shared: z.object({
    recall: AgentEvalDelta,
    precision: AgentEvalDelta,
    grounding: AgentEvalDelta,
    passed: AgentEvalDelta,
    cost_usd: AgentEvalDelta,
  }),
  warnings: z.array(AgentEvalComparisonWarning),
  same_configuration: z.boolean(),
  config: z.object({
    provider: AgentEvalChange,
    model: AgentEvalChange,
    strategy: AgentEvalChange,
    skills: z.array(AgentEvalSkillChange),
  }),
  prompt_diff: z.array(AgentEvalPromptDiffLine),
  promote: z.object({ old: AgentEvalPromote, new: AgentEvalPromote }),
});
export type AgentEvalComparison = z.infer<typeof AgentEvalComparison>;

// ---- Dashboard ----
export const AgentEvalDashboardAgent = z.object({
  id: z.string(),
  name: z.string(),
  provider: z.string(),
  model: z.string(),
  latest: AgentEvalRunSummary.nullable(),
  newer_full: AgentEvalNewerFull.nullable(),
});
export type AgentEvalDashboardAgent = z.infer<typeof AgentEvalDashboardAgent>;

export const AgentEvalDashboard = z.object({
  agents: z.array(AgentEvalDashboardAgent),
  runs: z.array(AgentEvalRunSummary),
});
export type AgentEvalDashboard = z.infer<typeof AgentEvalDashboard>;
