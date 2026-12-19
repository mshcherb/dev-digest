import { sql } from 'drizzle-orm';
import {
  pgTable,
  uuid,
  text,
  integer,
  boolean,
  jsonb,
  timestamp,
  doublePrecision,
  index,
  uniqueIndex,
} from 'drizzle-orm/pg-core';
import { now } from './_shared';
import { workspaces } from './core';
import { pullRequests } from './pulls';
import { agents } from './agents';

// ============================================================ Eval / Conformance / Compose

// ---- Agent eval pipeline (SPEC-03, module `modules/evals`) ----

/**
 * A frozen eval case of one agent. `source_finding_id` and `provenance` only record where the case
 * came from: no FK to findings, reviews or PRs, so the case outlives them (AC-14). One case per
 * finding (AC-12): unique, and NULLs (manual cases) stay distinct. Deleting the agent deletes its
 * cases (AC-22).
 */
export const evalCases = pgTable(
  'eval_cases',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    agentId: uuid('agent_id')
      .notNull()
      .references(() => agents.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    kind: text('kind', { enum: ['must_find', 'must_not_flag'] }).notNull(),
    state: text('state', { enum: ['draft', 'confirmed'] }).notNull(),
    note: text('note'),
    prNumber: integer('pr_number'),
    prTitle: text('pr_title').notNull(),
    prAuthor: text('pr_author'),
    prBody: text('pr_body'),
    diff: text('diff').notNull(),
    expectations: jsonb('expectations').notNull(),
    contentHash: text('content_hash').notNull(),
    sourceFindingId: uuid('source_finding_id'),
    provenance: jsonb('provenance'),
    createdAt: now(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => ({
    sourceFindingUq: uniqueIndex('eval_cases_source_finding_uq').on(t.sourceFindingId),
    agentIdx: index('eval_cases_agent_idx').on(t.agentId, t.createdAt),
  }),
);

/**
 * One eval run with the configuration it used. `agent_id` has no FK: runs outlive the agent and the
 * id is needed for the history. At most one running run per agent (AC-31).
 */
export const evalRuns = pgTable(
  'eval_runs',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    agentId: uuid('agent_id').notNull(),
    agentName: text('agent_name').notNull(),
    agentVersion: integer('agent_version').notNull(),
    scope: text('scope', { enum: ['full', 'single'] }).notNull(),
    status: text('status', {
      enum: ['running', 'completed', 'completed_with_errors', 'failed'],
    }).notNull(),
    failReason: text('fail_reason', {
      enum: ['no_case_scored', 'interrupted', 'store_failed', 'internal'],
    }),
    provider: text('provider').notNull(),
    model: text('model').notNull(),
    strategy: text('strategy').notNull(),
    systemPrompt: text('system_prompt').notNull(),
    skills: jsonb('skills').notNull(),
    fingerprint: text('fingerprint').notNull(),
    datasetVersion: text('dataset_version').notNull(),
    caseCount: integer('case_count').notNull(),
    tp: integer('tp').notNull().default(0),
    mustFindTotal: integer('must_find_total').notNull().default(0),
    fp: integer('fp').notNull().default(0),
    kept: integer('kept').notNull().default(0),
    dropped: integer('dropped').notNull().default(0),
    duplicates: integer('duplicates').notNull().default(0),
    unlabelled: integer('unlabelled').notNull().default(0),
    passed: integer('passed').notNull().default(0),
    scored: integer('scored').notNull().default(0),
    errors: integer('errors').notNull().default(0),
    recall: doublePrecision('recall'),
    precision: doublePrecision('precision'),
    grounding: doublePrecision('grounding'),
    tokensIn: integer('tokens_in').notNull().default(0),
    tokensOut: integer('tokens_out').notNull().default(0),
    costUsd: doublePrecision('cost_usd'),
    costComplete: boolean('cost_complete').notNull().default(true),
    durationMs: integer('duration_ms'),
    startedAt: timestamp('started_at', { withTimezone: true }).defaultNow().notNull(),
    finishedAt: timestamp('finished_at', { withTimezone: true }),
  },
  (t) => ({
    agentRunningUq: uniqueIndex('eval_runs_agent_running_uq')
      .on(t.agentId)
      .where(sql`${t.status} = 'running'`),
    workspaceStartedIdx: index('eval_runs_ws_started_idx').on(t.workspaceId, t.startedAt.desc()),
    agentStartedIdx: index('eval_runs_agent_started_idx').on(t.agentId, t.startedAt.desc()),
  }),
);

/**
 * The result of one case in one run, with a full copy of the case as it was run (AC-26, AC-27).
 * `case_id` has no FK: results outlive the case (AC-21).
 */
export const evalRunResults = pgTable(
  'eval_run_results',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    runId: uuid('run_id')
      .notNull()
      .references(() => evalRuns.id, { onDelete: 'cascade' }),
    caseId: uuid('case_id').notNull(),
    position: integer('position').notNull(),
    caseName: text('case_name').notNull(),
    caseKind: text('case_kind', { enum: ['must_find', 'must_not_flag'] }).notNull(),
    contentHash: text('content_hash').notNull(),
    prNumber: integer('pr_number'),
    prTitle: text('pr_title').notNull(),
    prAuthor: text('pr_author'),
    prBody: text('pr_body'),
    diff: text('diff').notNull(),
    expectations: jsonb('expectations').notNull(),
    status: text('status', { enum: ['pending', 'scored', 'error'] }).notNull().default('pending'),
    errorReason: text('error_reason', {
      enum: ['provider_error', 'timeout', 'invalid_answer', 'input_too_large', 'interrupted', 'internal'],
    }),
    passed: boolean('passed'),
    expected: integer('expected'),
    got: integer('got'),
    outcomes: jsonb('outcomes'),
    kept: jsonb('kept').notNull().default(sql`'[]'::jsonb`),
    dropped: jsonb('dropped').notNull().default(sql`'[]'::jsonb`),
    matched: integer('matched').notNull().default(0),
    violated: integer('violated').notNull().default(0),
    duplicates: integer('duplicates').notNull().default(0),
    unlabelled: integer('unlabelled').notNull().default(0),
    durationMs: integer('duration_ms'),
    tokensIn: integer('tokens_in').notNull().default(0),
    tokensOut: integer('tokens_out').notNull().default(0),
    costUsd: doublePrecision('cost_usd'),
  },
  (t) => ({
    runCaseUq: uniqueIndex('eval_run_results_run_case_uq').on(t.runId, t.caseId),
    caseIdx: index('eval_run_results_case_idx').on(t.caseId),
  }),
);

export const conformanceChecks = pgTable('conformance_checks', {
  id: uuid('id').primaryKey().defaultRandom(),
  prId: uuid('pr_id')
    .notNull()
    .references(() => pullRequests.id, { onDelete: 'cascade' }),
  specId: text('spec_id').notNull(),
  completenessPct: doublePrecision('completeness_pct'),
  items: jsonb('items'),
});

export const composedReviews = pgTable('composed_reviews', {
  id: uuid('id').primaryKey().defaultRandom(),
  prId: uuid('pr_id')
    .notNull()
    .references(() => pullRequests.id, { onDelete: 'cascade' }),
  body: text('body').notNull(),
  verdict: text('verdict'),
  postedAt: timestamp('posted_at', { withTimezone: true }),
  githubReviewId: text('github_review_id'),
});
