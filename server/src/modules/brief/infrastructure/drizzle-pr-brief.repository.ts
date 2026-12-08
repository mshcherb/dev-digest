import { and, eq } from 'drizzle-orm';
import { NotFoundError } from '../../../kernel/errors.js';
import type { Db } from '../../../db/client.js';
import * as t from '../../../db/schema.js';
import type { BriefRepository, StoredBriefLookup } from '../application/ports.js';
import type { StoredBrief } from '../domain/brief.js';
import { BriefStoreError } from './brief-store.error.js';
import { parseStoredBrief, toStoredJson } from './pr-brief.mapper.js';

export class DrizzlePrBriefRepository implements BriefRepository {
  constructor(private readonly db: Db) {}

  async get(workspaceId: string, prId: string): Promise<StoredBriefLookup> {
    const [row] = await this.db
      .select({ json: t.prBrief.json })
      .from(t.prBrief)
      .innerJoin(t.pullRequests, eq(t.pullRequests.id, t.prBrief.prId))
      .where(and(eq(t.pullRequests.workspaceId, workspaceId), eq(t.prBrief.prId, prId)));
    if (!row) return { kind: 'none' };
    const parsed = parseStoredBrief(row.json);
    return parsed.ok ? { kind: 'ok', record: parsed.record } : { kind: 'corrupt', issues: parsed.issues };
  }

  /** One upsert by `pr_id`; the row of another workspace's PR is never touched. */
  async upsert(workspaceId: string, prId: string, record: StoredBrief): Promise<void> {
    const json = toStoredJson(record);
    try {
      const [owned] = await this.db
        .select({ id: t.pullRequests.id })
        .from(t.pullRequests)
        .where(and(eq(t.pullRequests.workspaceId, workspaceId), eq(t.pullRequests.id, prId)));
      if (!owned) throw new NotFoundError('Pull request not found');
      await this.db
        .insert(t.prBrief)
        .values({ prId, json })
        .onConflictDoUpdate({ target: t.prBrief.prId, set: { json } });
    } catch (err) {
      if (err instanceof NotFoundError) throw err;
      // The raw error carries the parameters (the model answer), and the error handler logs it whole.
      throw new BriefStoreError(err);
    }
  }
}
