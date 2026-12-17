import { z } from 'zod';
import type * as t from '../../../db/schema.js';
import type { CaseProvenance, EvalCase } from '../domain/case.js';
import type { Expectation } from '../domain/types.js';
import type { NewEvalCase } from '../application/ports.js';

type CaseRow = typeof t.evalCases.$inferSelect;

const expectationSchema = z.object({
  file: z.string(),
  startLine: z.number().int().nullable(),
  endLine: z.number().int().nullable(),
  severity: z.string().nullable().optional(),
  category: z.string().nullable().optional(),
  title: z.string().nullable().optional(),
});

const provenanceSchema = z.object({
  findingId: z.string(),
  repo: z.string(),
  prNumber: z.number().int(),
  headSha: z.string(),
  decision: z.enum(['accepted', 'dismissed']),
  diffSource: z.enum(['clone', 'stored_patches']),
});

/** jsonb comes back as `unknown`: parse it instead of casting. */
export function parseExpectations(value: unknown): Expectation[] {
  return z.array(expectationSchema).parse(value);
}

export function parseProvenance(value: unknown): CaseProvenance | null {
  return value === null || value === undefined ? null : provenanceSchema.parse(value);
}

export function toDomainCase(row: CaseRow): EvalCase {
  return {
    id: row.id,
    agentId: row.agentId,
    name: row.name,
    kind: row.kind,
    state: row.state,
    note: row.note,
    prNumber: row.prNumber,
    prTitle: row.prTitle,
    prAuthor: row.prAuthor,
    prBody: row.prBody,
    diff: row.diff,
    expectations: parseExpectations(row.expectations),
    provenance: parseProvenance(row.provenance),
    contentHash: row.contentHash,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

export function toCaseColumns(workspaceId: string, c: NewEvalCase): typeof t.evalCases.$inferInsert {
  return {
    workspaceId,
    agentId: c.agentId,
    name: c.name,
    kind: c.kind,
    state: c.state,
    note: c.note,
    prNumber: c.prNumber,
    prTitle: c.prTitle,
    prAuthor: c.prAuthor,
    prBody: c.prBody,
    diff: c.diff,
    expectations: c.expectations,
    contentHash: c.contentHash,
    sourceFindingId: c.provenance?.findingId ?? null,
    provenance: c.provenance,
    createdAt: c.createdAt,
    updatedAt: c.updatedAt,
  };
}
