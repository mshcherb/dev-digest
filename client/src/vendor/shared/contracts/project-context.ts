import { z } from 'zod';

/**
 * Project context: Markdown documents found in a repository clone
 * (specs/, docs/, insights/, insights.md) that agents and skills can attach.
 * Only (repository, path) is stored; text is read from the clone at run time.
 */

export const ContextSource = z.enum(['specs', 'docs', 'insights']);
export type ContextSource = z.infer<typeof ContextSource>;

/** Max UTF-8 bytes of a document path (discovery and attachments). */
const pathWithinBytes = (p: string) => new TextEncoder().encode(p).length <= 1024;

export const ContextUsage = z.object({
  agents: z.number().int(),
  skills: z.number().int(),
});
export type ContextUsage = z.infer<typeof ContextUsage>;

export const ProjectDocument = z.object({
  path: z.string(),
  source: ContextSource,
  size_bytes: z.number().int(),
  tokens: z.number().int(),
  used_by: ContextUsage,
});
export type ProjectDocument = z.infer<typeof ProjectDocument>;

/** At most 500 documents in path order; `total_found` is the uncapped count. */
export const ProjectDocumentList = z.object({
  repo_id: z.string(),
  documents: z.array(ProjectDocument).max(500),
  total_found: z.number().int(),
  /** Tokens over the listed documents only. */
  tokens_total: z.number().int(),
});
export type ProjectDocumentList = z.infer<typeof ProjectDocumentList>;

export const ProjectDocumentDetail = ProjectDocument.extend({
  text: z.string(),
});
export type ProjectDocumentDetail = z.infer<typeof ProjectDocumentDetail>;

/** Ordered, full list of attached paths (replaces the stored list). */
export const ContextAttachmentsInput = z.object({
  paths: z.array(z.string().min(1).refine(pathWithinBytes)).max(500),
});
export type ContextAttachmentsInput = z.infer<typeof ContextAttachmentsInput>;

export const AttachedDocument = z.object({
  path: z.string(),
  source: ContextSource.nullable(),
  tokens: z.number().int().nullable(),
  /** True when the path is stored but no longer discovered. */
  missing: z.boolean(),
});
export type AttachedDocument = z.infer<typeof AttachedDocument>;

export const InheritedDocument = AttachedDocument.extend({
  skill_id: z.string(),
  skill_name: z.string(),
});
export type InheritedDocument = z.infer<typeof InheritedDocument>;

export const AgentContext = z.object({
  agent_id: z.string(),
  repo_id: z.string(),
  attached: z.array(AttachedDocument),
  inherited: z.array(InheritedDocument),
  tokens_total: z.number().int(),
});
export type AgentContext = z.infer<typeof AgentContext>;

export const SkillContext = z.object({
  skill_id: z.string(),
  repo_id: z.string(),
  attached: z.array(AttachedDocument),
  tokens_total: z.number().int(),
  /** The run-time section for this skill's documents; null when none. */
  serialized: z.string().nullable(),
});
export type SkillContext = z.infer<typeof SkillContext>;
