/** The linked-issue source over MockGitHubClient and a ManualTimer. */
import { describe, it, expect } from 'vitest';
import type { GitHubClient } from '@devdigest/shared';
import { MockGitHubClient } from '../src/adapters/mocks.js';
import { GithubLinkedIssueSource } from '../src/modules/brief/infrastructure/github-linked-issue.source.js';
import { ManualTimer } from './helpers/manual-timer.js';

const REPO = { owner: 'acme', name: 'api' };

function source(client: GitHubClient | (() => Promise<GitHubClient>), timer = new ManualTimer()) {
  const github = typeof client === 'function' ? client : async () => client;
  return { source: new GithubLinkedIssueSource({ github, timer }), timer };
}

describe('brief linked issue source', () => {
  it('AC-47: title and body are returned from one fetchIssueOnce call', async () => {
    const mock = new MockGitHubClient({
      issueOnce: async (_repo, n) => ({ number: n, title: 'Bug', body: 'Details', state: 'open' }),
    });
    const { source: s } = source(mock);
    const pending = s.fetch(REPO, 12);
    expect(await pending).toEqual({ ok: true, title: 'Bug', body: 'Details' });
    expect(mock.reads.filter((r) => r.method === 'fetchIssueOnce')).toEqual([
      { method: 'fetchIssueOnce', repo: 'acme/api', number: 12 },
    ]);
  });

  it('AC-47: an issue without a body gives an empty body', async () => {
    const mock = new MockGitHubClient({
      issueOnce: async (_repo, n) => ({ number: n, title: 'T', body: null, state: 'open' }),
    });
    expect(await source(mock).source.fetch(REPO, 1)).toEqual({ ok: true, title: 'T', body: '' });
  });

  it('NFR-09: a never-answering fetchIssueOnce → unavailable at 10 s, one call, signal aborted', async () => {
    let signalSeen: AbortSignal | undefined;
    let calls = 0;
    const mock = new MockGitHubClient({
      issueOnce: (_repo, _n, signal) => {
        calls += 1;
        signalSeen = signal;
        return new Promise((_, reject) =>
          signal.addEventListener('abort', () => reject(new Error('aborted'))),
        );
      },
    });
    const { source: s, timer } = source(mock);
    const pending = s.fetch(REPO, 3);
    await timer.waitForPending(1);
    await timer.advance(9_999);
    expect(signalSeen?.aborted).toBe(false);
    await timer.advance(1);
    expect(await pending).toEqual({ ok: false });
    expect(timer.registered).toEqual([10_000]);
    expect(calls).toBe(1);
    expect(signalSeen?.aborted).toBe(true);
  });

  it('AC-49: a throwing client → unavailable', async () => {
    const mock = new MockGitHubClient({
      issueOnce: async () => {
        throw new Error('boom');
      },
    });
    expect(await source(mock).source.fetch(REPO, 3)).toEqual({ ok: false });
  });

  it('AC-49: no GitHub token (github() rejects) → unavailable without a call', async () => {
    const mock = new MockGitHubClient();
    const { source: s } = source(async () => {
      throw new Error('GITHUB_TOKEN is not configured');
    });
    expect(await s.fetch(REPO, 3)).toEqual({ ok: false });
    expect(mock.reads).toHaveLength(0);
  });

  it('AC-49: an issue that does not exist (default stub 404) → unavailable', async () => {
    const mock = new MockGitHubClient({
      issueOnce: async () => {
        throw Object.assign(new Error('Not Found'), { status: 404 });
      },
    });
    expect(await source(mock).source.fetch(REPO, 99999)).toEqual({ ok: false });
  });
});
