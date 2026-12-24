import { pgTable, uuid, text, integer, bigint, jsonb, timestamp, doublePrecision, primaryKey, index, uniqueIndex } from 'drizzle-orm/pg-core';
import { workspaces } from './core';
import { agents } from './agents';
import { skills } from './skills';
import { pullRequests } from './pulls';
import { ciInstallations } from './ci';

// ============================================================ Observability

export const agentRuns = pgTable(
  'agent_runs',
  {
  id: uuid('id').primaryKey().defaultRandom(),
  workspaceId: uuid('workspace_id')
    .notNull()
    .references(() => workspaces.id, { onDelete: 'cascade' }),
  agentId: uuid('agent_id').references(() => agents.id, { onDelete: 'set null' }),
  prId: uuid('pr_id').references(() => pullRequests.id, { onDelete: 'set null' }),
  ranAt: timestamp('ran_at', { withTimezone: true }).defaultNow().notNull(),
  provider: text('provider'),
  model: text('model'),
  durationMs: integer('duration_ms'),
  tokensIn: integer('tokens_in'),
  tokensOut: integer('tokens_out'),
  costUsd: doublePrecision('cost_usd'),
  status: text('status'),
  /** Failure reason when status='failed' (LLM/API error, timeout, quota, …). */
  error: text('error'),
  source: text('source', { enum: ['local', 'ci'] }).notNull().default('local'),
  findingsCount: integer('findings_count'),
  grounding: text('grounding'),
  /** Review score (0-100) for this run; null on failed/cancelled runs. */
  score: integer('score'),
  /** Findings that tripped the agent's gate (severity ≥ ciFailOn). */
  blockers: integer('blockers'),
  /** Parent multi-agent run; null for single-agent runs. */
  multiRunId: uuid('multi_run_id').references(() => multiAgentRuns.id, { onDelete: 'set null' }),
  /** Agent name snapshot, survives agent deletion. */
  agentName: text('agent_name'),
  /** Agent version snapshot at run time. */
  agentVersion: integer('agent_version'),
  /** CI ingest: installation this run came from; null for local runs. */
  ciInstallationId: uuid('ci_installation_id').references(() => ciInstallations.id, {
    onDelete: 'set null',
  }),
  ciRepo: text('ci_repo'),
  ciRepoGithubId: bigint('ci_repo_github_id', { mode: 'number' }),
  externalPrNumber: integer('external_pr_number'),
  actionsRunId: bigint('actions_run_id', { mode: 'number' }),
  actionsRunAttempt: integer('actions_run_attempt'),
  actionsJobUrl: text('actions_job_url'),
  commitSha: text('commit_sha'),
  runnerVersion: text('runner_version'),
  verdict: text('verdict'),
  },
  (t) => ({
    ciRunUq: uniqueIndex('agent_runs_ci_run_uq').on(
      t.workspaceId,
      t.ciRepoGithubId,
      t.actionsRunId,
      t.actionsRunAttempt,
    ),
    agentRanAtIdx: index('agent_runs_agent_ran_at_idx').on(t.agentId, t.ranAt),
    workspaceRanAtIdx: index('agent_runs_workspace_ran_at_idx').on(t.workspaceId, t.ranAt),
    multiRunIdx: index('agent_runs_multi_run_idx').on(t.multiRunId),
    ciInstallationIdx: index('agent_runs_ci_installation_idx').on(t.ciInstallationId),
  }),
);

/** Snapshot of the skills that were in a run's prompt (feeds skill stats). */
export const agentRunSkills = pgTable(
  'agent_run_skills',
  {
    runId: uuid('run_id')
      .notNull()
      .references(() => agentRuns.id, { onDelete: 'cascade' }),
    skillId: uuid('skill_id')
      .notNull()
      .references(() => skills.id, { onDelete: 'cascade' }),
    version: integer('version').notNull(),
    order: integer('order').notNull(),
  },
  (t) => ({
    pk: primaryKey({ columns: [t.runId, t.skillId] }),
    skillIdx: index('agent_run_skills_skill_idx').on(t.skillId),
  }),
);

/** Whole trace of one run as a SINGLE jsonb document. */
export const runTraces = pgTable('run_traces', {
  runId: uuid('run_id')
    .primaryKey()
    .references(() => agentRuns.id, { onDelete: 'cascade' }),
  trace: jsonb('trace').notNull(),
});

export const multiAgentRuns = pgTable('multi_agent_runs', {
  id: uuid('id').primaryKey().defaultRandom(),
  workspaceId: uuid('workspace_id')
    .notNull()
    .references(() => workspaces.id, { onDelete: 'cascade' }),
  prId: uuid('pr_id')
    .notNull()
    .references(() => pullRequests.id, { onDelete: 'cascade' }),
  ranAt: timestamp('ran_at', { withTimezone: true }).defaultNow().notNull(),
  finishedAt: timestamp('finished_at', { withTimezone: true }),
});
