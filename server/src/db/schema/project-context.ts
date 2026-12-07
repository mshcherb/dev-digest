import { pgTable, uuid, text, integer, primaryKey, index, check } from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';
import { now } from './_shared';
import { workspaces } from './core';
import { repos } from './repos';
import { agents } from './agents';
import { skills } from './skills';

// ============================================================ Project context
// Attachments store (repository, path) only — never document text. `position`
// is not unique; readers order by (position, path).

export const agentContextDocuments = pgTable(
  'agent_context_documents',
  {
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    agentId: uuid('agent_id')
      .notNull()
      .references(() => agents.id, { onDelete: 'cascade' }),
    repoId: uuid('repo_id')
      .notNull()
      .references(() => repos.id, { onDelete: 'cascade' }),
    path: text('path').notNull(),
    position: integer('position').notNull(),
    createdAt: now(),
  },
  (t) => ({
    pk: primaryKey({ columns: [t.agentId, t.repoId, t.path] }),
    repoPathIdx: index('agent_context_documents_repo_path_idx').on(t.repoId, t.path),
    workspaceIdx: index('agent_context_documents_workspace_idx').on(t.workspaceId),
    pathBytes: check('agent_context_documents_path_bytes', sql`octet_length(${t.path}) <= 1024`),
    positionNonNegative: check('agent_context_documents_position_nn', sql`${t.position} >= 0`),
  }),
);

export const skillContextDocuments = pgTable(
  'skill_context_documents',
  {
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    skillId: uuid('skill_id')
      .notNull()
      .references(() => skills.id, { onDelete: 'cascade' }),
    repoId: uuid('repo_id')
      .notNull()
      .references(() => repos.id, { onDelete: 'cascade' }),
    path: text('path').notNull(),
    position: integer('position').notNull(),
    createdAt: now(),
  },
  (t) => ({
    pk: primaryKey({ columns: [t.skillId, t.repoId, t.path] }),
    repoPathIdx: index('skill_context_documents_repo_path_idx').on(t.repoId, t.path),
    workspaceIdx: index('skill_context_documents_workspace_idx').on(t.workspaceId),
    pathBytes: check('skill_context_documents_path_bytes', sql`octet_length(${t.path}) <= 1024`),
    positionNonNegative: check('skill_context_documents_position_nn', sql`${t.position} >= 0`),
  }),
);
