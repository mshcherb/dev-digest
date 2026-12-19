import { and, eq } from 'drizzle-orm';
import type { Db } from '../../../db/client.js';
import * as t from '../../../db/schema.js';
import type { DecidedFinding, DecidedFindingReader } from '../application/finding-for-eval.js';

export class DrizzleDecidedFindingReader implements DecidedFindingReader {
  constructor(private readonly db: Db) {}

  async find(workspaceId: string, findingId: string): Promise<DecidedFinding | null> {
    // The workspace comes from the PR: findings and reviews are scoped through it.
    const [row] = await this.db
      .select({ finding: t.findings, review: t.reviews, pull: t.pullRequests, repoFullName: t.repos.fullName })
      .from(t.findings)
      .innerJoin(t.reviews, eq(t.reviews.id, t.findings.reviewId))
      .innerJoin(t.pullRequests, eq(t.pullRequests.id, t.reviews.prId))
      .innerJoin(t.repos, eq(t.repos.id, t.pullRequests.repoId))
      .where(and(eq(t.findings.id, findingId), eq(t.pullRequests.workspaceId, workspaceId)));
    if (!row) return null;
    const { finding: f, review, pull } = row;
    return {
      finding: {
        id: f.id,
        file: f.file,
        startLine: f.startLine,
        endLine: f.endLine,
        severity: f.severity,
        category: f.category,
        title: f.title,
        kind: f.kind,
        accepted: f.acceptedAt !== null,
        dismissed: f.dismissedAt !== null,
      },
      agentId: review.agentId,
      pull: {
        id: pull.id,
        number: pull.number,
        title: pull.title,
        author: pull.author,
        body: pull.body,
        headSha: pull.headSha,
        lastReviewedSha: pull.lastReviewedSha,
      },
      repoFullName: row.repoFullName,
    };
  }
}
