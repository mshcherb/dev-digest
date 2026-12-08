import type { GitHubClient } from '@devdigest/shared';
import type { LinkedIssueResult, LinkedIssueSource, Timer } from '../application/ports.js';
import { ISSUE_DEADLINE_MS } from '../domain/constants.js';
import { withDeadline } from './deadline.js';

const UNAVAILABLE: LinkedIssueResult = { ok: false };

/**
 * The linked issue through `fetchIssueOnce`: one request, no retries, a 10 s
 * deadline that aborts it. Never throws: no token, a failed request, a missing
 * issue and a slow answer are all "unavailable".
 */
export class GithubLinkedIssueSource implements LinkedIssueSource {
  constructor(
    private readonly deps: { github: () => Promise<GitHubClient>; timer: Timer },
  ) {}

  async fetch(repo: { owner: string; name: string }, number: number): Promise<LinkedIssueResult> {
    try {
      const client = await this.deps.github();
      const outcome = await withDeadline<LinkedIssueResult>(
        this.deps.timer,
        ISSUE_DEADLINE_MS,
        async (signal) => {
          try {
            const issue = await client.fetchIssueOnce(repo, number, { signal });
            return { ok: true, title: issue.title, body: issue.body ?? '' };
          } catch {
            return UNAVAILABLE;
          }
        },
      );
      return outcome.timedOut ? UNAVAILABLE : outcome.value;
    } catch {
      return UNAVAILABLE;
    }
  }
}
