import { and, asc, eq } from 'drizzle-orm';
import type { Db } from '../../../db/client.js';
import * as t from '../../../db/schema.js';
import type { CurrentPullState, PullSnapshotReader } from '../application/ports.js';
import type { PullSnapshot } from '../domain/brief.js';

/** `pull_requests ⋈ repos` plus `pr_files`, read in one repeatable-read transaction. */
export class DrizzlePullSnapshotReader implements PullSnapshotReader {
  constructor(private readonly db: Db) {}

  load(workspaceId: string, prId: string): Promise<PullSnapshot | null> {
    return this.read(workspaceId, prId);
  }

  async currentState(workspaceId: string, prId: string): Promise<CurrentPullState | null> {
    const snapshot = await this.read(workspaceId, prId);
    return snapshot ? { headSha: snapshot.headSha, files: snapshot.files } : null;
  }

  private read(workspaceId: string, prId: string): Promise<PullSnapshot | null> {
    // The PR row and its files may come from different refreshes unless read together.
    return this.db.transaction(
      async (tx) => {
        const [row] = await tx
          .select({
            repoId: t.pullRequests.repoId,
            title: t.pullRequests.title,
            body: t.pullRequests.body,
            headSha: t.pullRequests.headSha,
            owner: t.repos.owner,
            name: t.repos.name,
          })
          .from(t.pullRequests)
          .innerJoin(t.repos, eq(t.repos.id, t.pullRequests.repoId))
          .where(and(eq(t.pullRequests.workspaceId, workspaceId), eq(t.pullRequests.id, prId)));
        if (!row) return null;
        const files = await tx
          .select({
            path: t.prFiles.path,
            additions: t.prFiles.additions,
            deletions: t.prFiles.deletions,
            patch: t.prFiles.patch,
          })
          .from(t.prFiles)
          .where(eq(t.prFiles.prId, prId))
          .orderBy(asc(t.prFiles.path));
        return { ...row, body: row.body ?? '', files };
      },
      { isolationLevel: 'repeatable read', accessMode: 'read only' },
    );
  }
}
