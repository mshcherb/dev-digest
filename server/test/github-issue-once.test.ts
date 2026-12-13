import { describe, it, expect } from 'vitest';
import { OctokitGitHubClient } from '../src/adapters/github/octokit.js';

const repo = { owner: 'acme', name: 'api' };

function json(status: number, body: unknown, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', ...headers },
  });
}

function client(answer: (call: number, init?: RequestInit) => Promise<Response>) {
  const calls: { url: string; init?: RequestInit }[] = [];
  const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
    calls.push({ url: String(input), init });
    return answer(calls.length, init);
  }) as typeof fetch;
  return { calls, gh: new OctokitGitHubClient('ghp_fake', { fetch: fetchImpl }) };
}

describe('GitHubClient.fetchIssueOnce', () => {
  it('AC-47: title and body are returned', async () => {
    const { gh, calls } = client(async () =>
      json(200, { number: 7, title: 'Fix retries', body: 'details', state: 'open' }),
    );
    const issue = await gh.fetchIssueOnce(repo, 7, { signal: new AbortController().signal });
    expect(issue).toEqual({ number: 7, title: 'Fix retries', body: 'details', state: 'open' });
    expect(calls).toHaveLength(1);
    expect(calls[0]!.url).toContain('/repos/acme/api/issues/7');
  });

  it('NFR-09: a 500 answer is one request and rejects', async () => {
    const { gh, calls } = client(async () => json(500, { message: 'boom' }));
    await expect(gh.fetchIssueOnce(repo, 7, { signal: new AbortController().signal })).rejects.toBeTruthy();
    expect(calls).toHaveLength(1);
  });

  it('NFR-09: a 429 / secondary rate limit answer is one request', async () => {
    const { gh, calls } = client(async () =>
      json(
        403,
        { message: 'You have exceeded a secondary rate limit.' },
        { 'retry-after': '1', 'x-ratelimit-remaining': '0' },
      ),
    );
    await expect(gh.fetchIssueOnce(repo, 7, { signal: new AbortController().signal })).rejects.toBeTruthy();
    const second = client(async () => json(429, { message: 'slow down' }, { 'retry-after': '1' }));
    await expect(
      second.gh.fetchIssueOnce(repo, 7, { signal: new AbortController().signal }),
    ).rejects.toBeTruthy();
    expect(calls).toHaveLength(1);
    expect(second.calls).toHaveLength(1);
  });

  it('NFR-09: a network error is one request', async () => {
    const { gh, calls } = client(async () => {
      throw new TypeError('fetch failed');
    });
    await expect(gh.fetchIssueOnce(repo, 7, { signal: new AbortController().signal })).rejects.toBeTruthy();
    expect(calls).toHaveLength(1);
  });

  it('AC-49: an aborted signal rejects without a second request', async () => {
    const ctrl = new AbortController();
    const { gh, calls } = client(
      (_n, init) =>
        new Promise<Response>((_res, rej) => {
          init?.signal?.addEventListener('abort', () => rej(new DOMException('aborted', 'AbortError')));
        }),
    );
    const p = gh.fetchIssueOnce(repo, 7, { signal: ctrl.signal });
    setTimeout(() => ctrl.abort(), 10);
    await expect(p).rejects.toBeTruthy();
    expect(calls).toHaveLength(1);
  });
});
