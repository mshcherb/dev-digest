import { and, asc, eq, sql } from 'drizzle-orm';
import type { Db } from '../../../db/client.js';
import * as t from '../../../db/schema.js';
import type { CaseState, EvalCase } from '../domain/case.js';
import { caseExists } from '../domain/errors.js';
import type { EvalCaseChange, EvalCaseRepository, NewEvalCase, PrCaseLink } from '../application/ports.js';
import { EvalStoreError } from './eval-store.error.js';
import { toCaseColumns, toDomainCase } from './eval.mapper.js';
import { uniqueViolation } from './unique-violation.js';

const SOURCE_FINDING_UQ = 'eval_cases_source_finding_uq';

export class DrizzleEvalCaseRepository implements EvalCaseRepository {
  constructor(private readonly db: Db) {}

  async findBySourceFinding(workspaceId: string, findingId: string): Promise<EvalCase | null> {
    return this.one(
      and(eq(t.evalCases.workspaceId, workspaceId), eq(t.evalCases.sourceFindingId, findingId)),
    );
  }

  async insert(workspaceId: string, newCase: NewEvalCase): Promise<EvalCase> {
    let row;
    try {
      [row] = await this.db.insert(t.evalCases).values(toCaseColumns(workspaceId, newCase)).returning();
    } catch (err) {
      // The constraint decides, also for two simultaneous saves (AC-12).
      if (uniqueViolation(err) === SOURCE_FINDING_UQ && newCase.provenance) {
        const existing = await this.findBySourceFinding(workspaceId, newCase.provenance.findingId);
        if (existing) throw caseExists(existing.id);
      }
      throw new EvalStoreError(err);
    }
    if (!row) throw new EvalStoreError(null);
    return toDomainCase(row);
  }

  get(workspaceId: string, caseId: string): Promise<EvalCase | null> {
    return this.one(and(eq(t.evalCases.workspaceId, workspaceId), eq(t.evalCases.id, caseId)));
  }

  async update(workspaceId: string, caseId: string, change: EvalCaseChange): Promise<EvalCase | null> {
    try {
      const [row] = await this.db
        .update(t.evalCases)
        .set({
          name: change.name,
          note: change.note,
          expectations: change.expectations,
          diff: change.diff,
          prTitle: change.prTitle,
          prBody: change.prBody,
          contentHash: change.contentHash,
          updatedAt: change.updatedAt,
        })
        .where(and(eq(t.evalCases.workspaceId, workspaceId), eq(t.evalCases.id, caseId)))
        .returning();
      return row ? toDomainCase(row) : null;
    } catch (err) {
      throw new EvalStoreError(err);
    }
  }

  async setState(workspaceId: string, caseId: string, state: CaseState, updatedAt: Date): Promise<EvalCase | null> {
    try {
      const [row] = await this.db
        .update(t.evalCases)
        .set({ state, updatedAt })
        .where(and(eq(t.evalCases.workspaceId, workspaceId), eq(t.evalCases.id, caseId)))
        .returning();
      return row ? toDomainCase(row) : null;
    } catch (err) {
      throw new EvalStoreError(err);
    }
  }

  async delete(workspaceId: string, caseId: string): Promise<boolean> {
    try {
      const rows = await this.db
        .delete(t.evalCases)
        .where(and(eq(t.evalCases.workspaceId, workspaceId), eq(t.evalCases.id, caseId)))
        .returning({ id: t.evalCases.id });
      return rows.length > 0;
    } catch (err) {
      throw new EvalStoreError(err);
    }
  }

  async listByPull(workspaceId: string, repoFullName: string, prNumber: number): Promise<PrCaseLink[]> {
    try {
      const rows = await this.db
        .select({ id: t.evalCases.id, agentId: t.evalCases.agentId, sourceFindingId: t.evalCases.sourceFindingId })
        .from(t.evalCases)
        .where(
          and(
            eq(t.evalCases.workspaceId, workspaceId),
            sql`${t.evalCases.provenance}->>'repo' = ${repoFullName}`,
            sql`${t.evalCases.provenance}->>'prNumber' = ${String(prNumber)}`,
          ),
        )
        .orderBy(asc(t.evalCases.createdAt), asc(t.evalCases.id));
      return rows.flatMap((r) =>
        r.sourceFindingId ? [{ findingId: r.sourceFindingId, caseId: r.id, agentId: r.agentId }] : [],
      );
    } catch (err) {
      throw new EvalStoreError(err);
    }
  }

  private async one(where: ReturnType<typeof and>): Promise<EvalCase | null> {
    try {
      const [row] = await this.db.select().from(t.evalCases).where(where);
      return row ? toDomainCase(row) : null;
    } catch (err) {
      throw new EvalStoreError(err);
    }
  }
}
