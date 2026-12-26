// Covers:
// - listCompletedWorkflowRuns: URL, status/per_page params, snake_case mapping, one request; 404 -> found:false; 500 is one request (no retry)
// - listRunArtifacts maps size/digest/expired and keeps digest null when GitHub omits it
// - downloadArtifactZip: two hops, token only on the first, none on the redirect target (NFR-07); streamed maxBytes limit (NFR-04); 410 rejects
// - getRepository and getPullRequestState mapping (merged:true, mergedAt from merged_at string or null; AC-50)
// - commitFiles: deletePaths become createTree entries with sha:null (AC-27); resetToBase parents on the base head and force-updates the ref (AC-96)
// - SR-2 / AC-96: resetToBase rejects with 0 requests on the base branch, on branch === base and on a non-devdigest/ branch; devdigest/ci still works
// - openPullRequest and findOpenPr return {url, number}
import { describe, it, expect } from 'vitest';
import { OctokitGitHubClient } from '../src/adapters/github/octokit.js';
import { GitHubArtifactError } from '../src/adapters/github/artifact-error.js';

const repo = { owner: 'acme', name: 'api' };

type Call = { url: string; method: string; init?: RequestInit; body: any };

function json(status: number, body: unknown, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', ...headers },
  });
}

function client(answer: (call: Call, n: number) => Promise<Response> | Response) {
  const calls: Call[] = [];
  const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = input instanceof Request ? input.url : String(input);
    const raw = init?.body;
    const call: Call = {
      url: decodeURIComponent(url),
      method: (init?.method ?? 'GET').toUpperCase(),
      init,
      body: typeof raw === 'string' ? JSON.parse(raw) : undefined,
    };
    calls.push(call);
    return answer(call, calls.length);
  }) as typeof fetch;
  return { calls, gh: new OctokitGitHubClient('ghp_fake', { fetch: fetchImpl }) };
}

function header(init: RequestInit | undefined, name: string): string | null {
  const h = init?.headers;
  if (!h) return null;
  if (h instanceof Headers) return h.get(name);
  if (Array.isArray(h)) return h.find(([k]) => k!.toLowerCase() === name)?.[1] ?? null;
  const rec = h as Record<string, string>;
  const key = Object.keys(rec).find((k) => k.toLowerCase() === name);
  return key ? rec[key]! : null;
}

function streamOf(chunks: Uint8Array[]): Response {
  let i = 0;
  const body = new ReadableStream<Uint8Array>({
    pull(ctrl) {
      if (i < chunks.length) ctrl.enqueue(chunks[i++]!);
      else ctrl.close();
    },
  });
  return new Response(body, { status: 200 });
}

describe('GitHubClient workflow runs', () => {
  const rawRun = {
    id: 99,
    run_attempt: 2,
    event: 'pull_request',
    path: '.github/workflows/devdigest-review.yml',
    head_sha: 'abc123',
    conclusion: 'success',
    run_started_at: '2026-12-01T10:00:00Z',
    html_url: 'https://github.com/acme/api/actions/runs/99',
    repository: { id: 11 },
    head_repository: { id: 12 },
    pull_requests: [{ number: 5 }, { number: 6 }],
  };

  it('AC-35: lists completed runs of one workflow file with one request and maps the fields', async () => {
    const { gh, calls } = client(() =>
      json(200, {
        total_count: 2,
        workflow_runs: [rawRun, { ...rawRun, id: 98, conclusion: null, head_repository: null, pull_requests: [] }],
      }),
    );
    const res = await gh.listCompletedWorkflowRuns(repo, 'devdigest-review.yml', { perPage: 30 });
    expect(calls).toHaveLength(1);
    expect(calls[0]!.method).toBe('GET');
    const url = new URL(calls[0]!.url);
    expect(url.pathname).toBe('/repos/acme/api/actions/workflows/devdigest-review.yml/runs');
    expect(url.searchParams.get('status')).toBe('completed');
    expect(url.searchParams.get('per_page')).toBe('30');
    expect(res).toEqual({
      found: true,
      runs: [
        {
          id: 99,
          attempt: 2,
          event: 'pull_request',
          path: '.github/workflows/devdigest-review.yml',
          headSha: 'abc123',
          conclusion: 'success',
          startedAt: '2026-12-01T10:00:00Z',
          htmlUrl: 'https://github.com/acme/api/actions/runs/99',
          repositoryId: 11,
          headRepositoryId: 12,
          pullNumbers: [5, 6],
        },
        {
          id: 98,
          attempt: 2,
          event: 'pull_request',
          path: '.github/workflows/devdigest-review.yml',
          headSha: 'abc123',
          conclusion: null,
          startedAt: '2026-12-01T10:00:00Z',
          htmlUrl: 'https://github.com/acme/api/actions/runs/99',
          repositoryId: 11,
          headRepositoryId: null,
          pullNumbers: [],
        },
      ],
    });
  });

  it('AC-35: an unknown workflow (404) is {found:false} after one request', async () => {
    const { gh, calls } = client(() => json(404, { message: 'Not Found' }));
    const res = await gh.listCompletedWorkflowRuns(repo, 'devdigest-review.yml', { perPage: 30 });
    expect(res).toEqual({ found: false });
    expect(calls).toHaveLength(1);
  });

  it('NFR-03: a 500 answer is one request and rejects (no retry)', async () => {
    const { gh, calls } = client(() => json(500, { message: 'boom' }));
    await expect(
      gh.listCompletedWorkflowRuns(repo, 'devdigest-review.yml', { perPage: 30 }),
    ).rejects.toBeTruthy();
    expect(calls).toHaveLength(1);
  });
});

describe('GitHubClient.listRunArtifacts', () => {
  it('AC-38: maps size, digest and expired; a missing digest is null', async () => {
    const { gh, calls } = client(() =>
      json(200, {
        total_count: 2,
        artifacts: [
          { id: 1, name: 'devdigest-result', size_in_bytes: 1234, digest: 'sha256:abc', expired: false },
          { id: 2, name: 'other', size_in_bytes: 5, expired: true },
        ],
      }),
    );
    const res = await gh.listRunArtifacts(repo, 99);
    expect(calls).toHaveLength(1);
    expect(new URL(calls[0]!.url).pathname).toBe('/repos/acme/api/actions/runs/99/artifacts');
    expect(res).toEqual([
      { id: 1, name: 'devdigest-result', sizeBytes: 1234, digest: 'sha256:abc', expired: false },
      { id: 2, name: 'other', sizeBytes: 5, digest: null, expired: true },
    ]);
  });
});

describe('GitHubClient.downloadArtifactZip', () => {
  const zipUrl = '/repos/acme/api/actions/artifacts/7/zip';
  const blobUrl = 'https://blob.example.net/signed?sig=xyz';

  it('NFR-07: first hop carries the token and does not follow redirects; the Location hop carries no authorization', async () => {
    const { gh, calls } = client((call) =>
      call.url.includes(zipUrl)
        ? new Response(null, { status: 302, headers: { location: blobUrl } })
        : streamOf([new Uint8Array([1, 2, 3]), new Uint8Array([4, 5])]),
    );
    const zip = await gh.downloadArtifactZip(repo, 7, { maxBytes: 100 });
    expect(Array.from(zip)).toEqual([1, 2, 3, 4, 5]);
    expect(calls).toHaveLength(2);
    expect(calls[0]!.url).toContain(zipUrl);
    expect(header(calls[0]!.init, 'authorization')).toContain('ghp_fake');
    expect(calls[0]!.init?.redirect).toBe('manual');
    expect(calls[1]!.url).toBe(blobUrl);
    expect(header(calls[1]!.init, 'authorization')).toBeNull();
  });

  it('NFR-04: a body streamed past maxBytes rejects with GitHubArtifactError too_large', async () => {
    const { gh } = client((call) =>
      call.url.includes(zipUrl)
        ? new Response(null, { status: 302, headers: { location: blobUrl } })
        : streamOf([new Uint8Array(8), new Uint8Array(8), new Uint8Array(8)]),
    );
    const err = await gh.downloadArtifactZip(repo, 7, { maxBytes: 20 }).catch((e) => e);
    expect(err).toBeInstanceOf(GitHubArtifactError);
    expect((err as GitHubArtifactError).problem).toBe('too_large');
  });

  it('NFR-04: a body of exactly maxBytes is accepted', async () => {
    const { gh } = client((call) =>
      call.url.includes(zipUrl)
        ? new Response(null, { status: 302, headers: { location: blobUrl } })
        : streamOf([new Uint8Array(10), new Uint8Array(10)]),
    );
    const zip = await gh.downloadArtifactZip(repo, 7, { maxBytes: 20 });
    expect(zip.byteLength).toBe(20);
  });

  it('AC-39: an expired artifact (410) rejects', async () => {
    const { gh, calls } = client(() => json(410, { message: 'Gone' }));
    await expect(gh.downloadArtifactZip(repo, 7, { maxBytes: 100 })).rejects.toBeTruthy();
    expect(calls).toHaveLength(1);
  });
});

describe('GitHubClient repository and PR state', () => {
  it('AC-84: getRepository maps the id and the default branch', async () => {
    const { gh, calls } = client(() => json(200, { id: 4242, default_branch: 'trunk', private: true }));
    expect(await gh.getRepository(repo)).toEqual({ githubId: 4242, defaultBranch: 'trunk' });
    expect(new URL(calls[0]!.url).pathname).toBe('/repos/acme/api');
  });

  it('AC-35 / AC-50: getPullRequestState maps merged_at (with merged:true and state)', async () => {
    const { gh, calls } = client(() =>
      json(200, { number: 5, state: 'closed', merged: true, merged_at: '2026-12-20T10:00:00Z' }),
    );
    expect(await gh.getPullRequestState(repo, 5)).toEqual({
      state: 'closed',
      merged: true,
      mergedAt: '2026-12-20T10:00:00Z',
    });
    expect(new URL(calls[0]!.url).pathname).toBe('/repos/acme/api/pulls/5');
  });

  it('AC-50: getPullRequestState gives mergedAt null for an open and for a closed-unmerged PR (merged_at null)', async () => {
    const open = client(() => json(200, { number: 6, state: 'open', merged: false, merged_at: null }));
    expect(await open.gh.getPullRequestState(repo, 6)).toEqual({ state: 'open', merged: false, mergedAt: null });
    const closed = client(() => json(200, { number: 7, state: 'closed', merged: false, merged_at: null }));
    expect(await closed.gh.getPullRequestState(repo, 7)).toEqual({ state: 'closed', merged: false, mergedAt: null });
  });
});

describe('GitHubClient.commitFiles', () => {
  /** Answers the Git Data API calls commitFiles makes; `branchSha` null means the branch is missing. */
  function gitApi(branchSha: string | null) {
    return client((call) => {
      const p = new URL(call.url).pathname;
      if (call.method === 'GET' && p.endsWith('/git/ref/heads/devdigest/ci')) {
        return branchSha
          ? json(200, { ref: 'refs/heads/devdigest/ci', object: { sha: branchSha } })
          : json(404, { message: 'Not Found' });
      }
      if (call.method === 'GET' && p.endsWith('/git/ref/heads/main')) {
        return json(200, { ref: 'refs/heads/main', object: { sha: 'basesha' } });
      }
      const commit = p.match(/\/git\/commits\/(\w+)$/);
      if (call.method === 'GET' && commit) {
        return json(200, { sha: commit[1], tree: { sha: `tree-of-${commit[1]}` } });
      }
      if (call.method === 'POST' && p.endsWith('/git/trees')) return json(201, { sha: 'newtree' });
      if (call.method === 'POST' && p.endsWith('/git/commits')) return json(201, { sha: 'newcommit' });
      if (call.method === 'POST' && p.endsWith('/git/refs')) return json(201, { ref: 'x' });
      if (call.method === 'PATCH' && p.includes('/git/refs/')) return json(200, { ref: 'x' });
      return json(500, { message: `unexpected ${call.method} ${p}` });
    });
  }

  const payload = {
    branch: 'devdigest/ci',
    base: 'main',
    message: 'chore: ci',
    files: [{ path: '.devdigest/agents/a.yml', contents: 'name: a\n' }],
  };

  it('NFR-09: one commit of N files makes at most N+4 content-writing requests', async () => {
    const { gh, calls } = gitApi('branchsha');
    const many = Array.from({ length: 40 }, (_, i) => ({ path: `.devdigest/runner/f${i}.js`, contents: `// ${i}` }));
    await gh.commitFiles(repo, { ...payload, files: many, deletePaths: ['.devdigest/agents/old.yaml'], resetToBase: true });
    const writes = calls.filter((c) => c.method !== 'GET');
    // files travel inline in one tree, so writes stay far below the N+4 budget (tree, commit, ref update)
    expect(writes.length).toBeLessThanOrEqual(many.length + 4);
    // and the commit is a single one
    expect(writes.filter((c) => c.url.endsWith('/git/commits'))).toHaveLength(1);
  });

  it('AC-27: deletePaths become createTree entries with sha:null next to the written files', async () => {
    const { gh, calls } = gitApi('branchsha');
    await gh.commitFiles(repo, { ...payload, deletePaths: ['.devdigest/agents/old.yml'] });
    const tree = calls.find((c) => c.method === 'POST' && c.url.endsWith('/git/trees'))!;
    expect(tree.body.tree).toEqual([
      { path: '.devdigest/agents/a.yml', mode: '100644', type: 'blob', content: 'name: a\n' },
      { path: '.devdigest/agents/old.yml', mode: '100644', type: 'blob', sha: null },
    ]);
  });

  it('AC-96: resetToBase on an existing branch parents the commit on the base head and force-updates the ref', async () => {
    const { gh, calls } = gitApi('branchsha');
    await gh.commitFiles(repo, { ...payload, resetToBase: true });
    const tree = calls.find((c) => c.method === 'POST' && c.url.endsWith('/git/trees'))!;
    const commit = calls.find((c) => c.method === 'POST' && c.url.endsWith('/git/commits'))!;
    const update = calls.find((c) => c.method === 'PATCH')!;
    expect(tree.body.base_tree).toBe('tree-of-basesha');
    expect(commit.body.parents).toEqual(['basesha']);
    expect(update.url).toContain('/git/refs/heads/devdigest/ci');
    expect(update.body).toMatchObject({ sha: 'newcommit', force: true });
  });

  it('AC-96: without resetToBase an existing branch keeps its own head as parent', async () => {
    const { gh, calls } = gitApi('branchsha');
    await gh.commitFiles(repo, payload);
    const commit = calls.find((c) => c.method === 'POST' && c.url.endsWith('/git/commits'))!;
    expect(commit.body.parents).toEqual(['branchsha']);
  });

  it('AC-96: resetToBase on a missing branch creates it from the base head', async () => {
    const { gh, calls } = gitApi(null);
    await gh.commitFiles(repo, { ...payload, resetToBase: true });
    const commit = calls.find((c) => c.method === 'POST' && c.url.endsWith('/git/commits'))!;
    const create = calls.find((c) => c.method === 'POST' && c.url.endsWith('/git/refs'))!;
    expect(commit.body.parents).toEqual(['basesha']);
    expect(create.body).toMatchObject({ ref: 'refs/heads/devdigest/ci', sha: 'newcommit' });
  });

  it.each([
    ['main', 'main'],
    ['devdigest/ci', 'devdigest/ci'],
    ['feature/x', 'main'],
  ])('SR-2 / AC-96: resetToBase on branch %s (base %s) rejects before any HTTP request', async (branch, base) => {
    const { gh, calls } = gitApi('branchsha');
    await expect(gh.commitFiles(repo, { ...payload, branch, base, resetToBase: true })).rejects.toThrow();
    expect(calls).toHaveLength(0);
  });

  it('SR-2 / AC-96: resetToBase on devdigest/ci (a missing branch) still commits', async () => {
    const { gh, calls } = gitApi(null);
    await gh.commitFiles(repo, { ...payload, branch: 'devdigest/ci', resetToBase: true });
    expect(calls.length).toBeGreaterThan(0);
  });

  it('SR-2: without resetToBase the guard does not apply, even when branch equals base', async () => {
    const { gh, calls } = gitApi('branchsha');
    await expect(gh.commitFiles(repo, { ...payload, branch: 'devdigest/ci', base: 'devdigest/ci' })).resolves.toBeTruthy();
    expect(calls.some((c) => c.method === 'POST' && c.url.endsWith('/git/commits'))).toBe(true);
  });
});

describe('GitHubClient pull request numbers', () => {
  it('R4: openPullRequest returns the url and the number from the GitHub answer', async () => {
    const { gh, calls } = client(() =>
      json(201, { number: 17, html_url: 'https://github.com/acme/api/pull/17' }),
    );
    const res = await gh.openPullRequest(repo, { title: 't', head: 'devdigest/ci', base: 'main', body: 'b' });
    expect(res).toEqual({ url: 'https://github.com/acme/api/pull/17', number: 17 });
    expect(calls[0]!.method).toBe('POST');
  });

  it('R4: findOpenPr returns the url and the number, or null when none is open', async () => {
    const hit = client(() => json(200, [{ number: 18, html_url: 'https://github.com/acme/api/pull/18' }]));
    expect(await hit.gh.findOpenPr(repo, 'devdigest/ci')).toEqual({
      url: 'https://github.com/acme/api/pull/18',
      number: 18,
    });
    const miss = client(() => json(200, []));
    expect(await miss.gh.findOpenPr(repo, 'devdigest/ci')).toBeNull();
  });
});
