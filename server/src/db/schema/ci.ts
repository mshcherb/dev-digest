import {
  pgTable,
  uuid,
  text,
  integer,
  bigint,
  jsonb,
  timestamp,
  doublePrecision,
  uniqueIndex,
} from 'drizzle-orm/pg-core';
import { agents } from './agents';
import { workspaces } from './core';

export const ciInstallations = pgTable('ci_installations', {
  id: uuid('id').primaryKey().defaultRandom(),
  agentId: uuid('agent_id')
    .notNull()
    .references(() => agents.id, { onDelete: 'cascade' }),
  repo: text('repo').notNull(),
  targetType: text('target_type', { enum: ['gha', 'circle', 'jenkins', 'cli'] }).notNull(),
  installedAt: timestamp('installed_at', { withTimezone: true }).defaultNow().notNull(),
  /** GitHub numeric repo id (survives renames); null for rows made before CI ingest. */
  repoGithubId: bigint('repo_github_id', { mode: 'number' }),
  agentSlug: text('agent_slug'),
  status: text('status'),
  workflowVersion: integer('workflow_version'),
  prUrl: text('pr_url'),
  prNumber: integer('pr_number'),
  branch: text('branch'),
  postAs: text('post_as'),
  triggers: jsonb('triggers'),
  failOn: text('fail_on'),
  agentVersion: integer('agent_version'),
  error: text('error'),
  lastSyncedAt: timestamp('last_synced_at', { withTimezone: true }),
  /** When the export PR merged; null until known and for older rows. */
  mergedAt: timestamp('merged_at', { withTimezone: true }),
});

export const ciRuns = pgTable('ci_runs', {
  id: uuid('id').primaryKey().defaultRandom(),
  ciInstallationId: uuid('ci_installation_id').references(() => ciInstallations.id, {
    onDelete: 'set null',
  }),
  prNumber: integer('pr_number'),
  ranAt: timestamp('ran_at', { withTimezone: true }),
  status: text('status'),
  findingsCount: integer('findings_count'),
  costUsd: doublePrecision('cost_usd'),
  githubUrl: text('github_url'),
  source: text('source'),
});

/** Workflow runs the ingest has looked at (also those it skipped), keyed like agent_runs_ci_run_uq. */
export const ciSeenRuns = pgTable(
  'ci_seen_runs',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    repoGithubId: bigint('repo_github_id', { mode: 'number' }).notNull(),
    actionsRunId: bigint('actions_run_id', { mode: 'number' }).notNull(),
    actionsRunAttempt: integer('actions_run_attempt').notNull(),
    conclusion: text('conclusion'),
    reason: text('reason'),
    seenAt: timestamp('seen_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => ({
    uq: uniqueIndex('ci_seen_runs_uq').on(
      t.workspaceId,
      t.repoGithubId,
      t.actionsRunId,
      t.actionsRunAttempt,
    ),
  }),
);
