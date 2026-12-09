import { NotFoundError } from '../../../kernel/errors.js';
import type { StoredBrief } from '../domain/brief.js';
import { filesFingerprint } from '../domain/fingerprint.js';
import type { BriefRepository, Hasher, Logger, PullSnapshotReader } from './ports.js';

export interface GetPrBriefResult {
  brief: StoredBrief | null;
  stale: boolean;
}

/**
 * The stored brief and whether the PR moved on since. Reads the database only:
 * no model, no network. An unparseable stored brief answers null and logs the PR id.
 */
export class GetPrBrief {
  constructor(
    private readonly deps: {
      pulls: PullSnapshotReader;
      briefs: BriefRepository;
      hasher: Hasher;
      logger: Logger;
    },
  ) {}

  async execute(query: { workspaceId: string; prId: string }): Promise<GetPrBriefResult> {
    const { workspaceId, prId } = query;
    const { pulls, briefs, hasher, logger } = this.deps;
    const current = await pulls.currentState(workspaceId, prId);
    if (!current) throw new NotFoundError('Pull request not found');

    const found = await briefs.get(workspaceId, prId);
    if (found.kind === 'none') return { brief: null, stale: false };
    if (found.kind === 'corrupt') {
      // Zod paths and codes only: never the stored text.
      logger.warn({ prId, issues: found.issues }, 'brief-cache: stored brief does not parse');
      return { brief: null, stale: false };
    }
    const { meta } = found.record;
    const stale =
      meta.headSha !== current.headSha ||
      meta.filesFingerprint !== filesFingerprint(current.files, (t) => hasher.sha256(t));
    return { brief: found.record, stale };
  }
}
