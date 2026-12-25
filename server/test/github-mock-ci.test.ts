// Covers the CI options of MockGitHubClient: failure injection, pre-existing open PRs,
// repository info per repo, workflow runs per repo and the write log
// (AC-21, AC-25, AC-26, AC-97, AC-48, AC-84, NFR-03, NFR-09)
import { describe, expect, it } from 'vitest';
import type { WorkflowRun } from '@devdigest/shared';
import { MockGitHubClient } from '../src/adapters/mocks.js';

const api = { owner: 'acme', name: 'api' };
const web = { owner: 'acme', name: 'web' };

function run(id: number): WorkflowRun {
  return {
    id,
    attempt: 1,
    event: 'pull_request',
    path: '.github/workflows/devdigest-review.yml',
    headSha: 'abc',
    conclusion: 'success',
    startedAt: '2026-01-15T12:00:00Z',
    htmlUrl: `https://github.com/acme/api/actions/runs/${id}`,
    repositoryId: 1,
    headRepositoryId: 1,
    pullNumbers: [7],
  };
}

describe('MockGitHubClient CI options', () => {
  it('AC-26: an injected failure is thrown for the named repo only', async () => {
    const boom = Object.assign(new Error('Forbidden'), { status: 403 });
    const gh = new MockGitHubClient({ failures: { getRepository: (r) => (r === 'acme/api' ? boom : undefined) } });
    // the failing repo throws the injected error
    await expect(gh.getRepository(api)).rejects.toBe(boom);
    // another repo is unaffected
    await expect(gh.getRepository(web)).resolves.toEqual({ githubId: 1, defaultBranch: 'main' });
  });

  it('AC-97: openPullRequest can fail after a successful commit, both writes are logged', async () => {
    const gh = new MockGitHubClient({ failures: { openPullRequest: () => new Error('422') } });
    await gh.commitFiles(api, { branch: 'devdigest/ci', base: 'main', message: 'm', files: [] });
    await expect(
      gh.openPullRequest(api, { title: 't', body: 'b', head: 'devdigest/ci', base: 'main' }),
    ).rejects.toThrow('422');
    // the commit stays recorded, the failed PR call is a write too, the PR is not stored
    expect({ writes: gh.writes, opened: gh.openedPrs.length, committed: gh.committed.length }).toEqual({
      writes: [
        { method: 'commitFiles', repo: 'acme/api' },
        { method: 'openPullRequest', repo: 'acme/api' },
      ],
      opened: 0,
      committed: 1,
    });
  });

  it('AC-25: commitFiles failure injection throws before anything is stored', async () => {
    const gh = new MockGitHubClient({ failures: { commitFiles: () => new Error('403') } });
    await expect(gh.commitFiles(api, { branch: 'devdigest/ci', base: 'main', message: 'm', files: [] })).rejects.toThrow(
      '403',
    );
    // a refused commit leaves no commit behind
    expect(gh.committed).toEqual([]);
  });

  it('AC-21: a pre-existing open PR is found by its branch', async () => {
    const pr = { url: 'https://github.com/acme/api/pull/9', number: 9 };
    const gh = new MockGitHubClient({ openPrs: { 'devdigest/ci': pr } });
    // the existing PR is returned for the export branch
    await expect(gh.findOpenPr(api, 'devdigest/ci')).resolves.toEqual(pr);
    // another branch has none
    await expect(gh.findOpenPr(api, 'feature/x')).resolves.toBeNull();
  });

  it('AC-26: findOpenPr can fail', async () => {
    const gh = new MockGitHubClient({ failures: { findOpenPr: () => new Error('network') } });
    // a network failure on the PR lookup reaches the caller
    await expect(gh.findOpenPr(api, 'devdigest/ci')).rejects.toThrow('network');
  });

  it('AC-48: repositories answer per repo and fall back to the default', async () => {
    const gh = new MockGitHubClient({ repositories: { 'acme/api': { githubId: 42, defaultBranch: 'trunk' } } });
    // a configured repo reports its own id and branch
    await expect(gh.getRepository(api)).resolves.toEqual({ githubId: 42, defaultBranch: 'trunk' });
    // an unlisted repo gets the default answer
    await expect(gh.getRepository(web)).resolves.toEqual({ githubId: 1, defaultBranch: 'main' });
  });

  it('NFR-03: workflow runs are per repo, with the shared list as the fallback', async () => {
    const file = '.github/workflows/devdigest-review.yml';
    const gh = new MockGitHubClient({
      workflowRuns: { [file]: [run(1)] },
      workflowRunsByRepo: { 'acme/api': { [file]: [run(2), run(3)] } },
    });
    const own = await gh.listCompletedWorkflowRuns(api, file, { perPage: 30 });
    const fallback = await gh.listCompletedWorkflowRuns(web, file, { perPage: 30 });
    // the repo with its own list sees only that list
    expect(own).toEqual({ found: true, runs: [run(2), run(3)] });
    // a repo without one falls back to the shared list
    expect(fallback).toEqual({ found: true, runs: [run(1)] });
  });

  it('AC-84: a repo with no runs listing answers found:false', async () => {
    const gh = new MockGitHubClient({ workflowRunsByRepo: { 'acme/api': {} } });
    // an unknown workflow file means "no runs yet", not an error
    await expect(gh.listCompletedWorkflowRuns(api, 'x.yml', { perPage: 30 })).resolves.toEqual({ found: false });
  });

  it('AC-48: read methods of the ingest path accept injected failures', async () => {
    const gh = new MockGitHubClient({
      failures: {
        listCompletedWorkflowRuns: () => new Error('runs'),
        listRunArtifacts: () => new Error('artifacts'),
        downloadArtifactZip: () => new Error('zip'),
        getPullRequestState: () => new Error('state'),
      },
    });
    const results = await Promise.allSettled([
      gh.listCompletedWorkflowRuns(api, 'x.yml', { perPage: 30 }),
      gh.listRunArtifacts(api, 1),
      gh.downloadArtifactZip(api, 1, { maxBytes: 10 }),
      gh.getPullRequestState(api, 1),
    ]);
    // every injected failure surfaces as that method's rejection
    expect(results.map((r) => (r.status === 'rejected' ? (r.reason as Error).message : 'ok'))).toEqual([
      'runs',
      'artifacts',
      'zip',
      'state',
    ]);
  });

  it('NFR-09: writes records review posts and comments, reads are not writes', async () => {
    const gh = new MockGitHubClient();
    await gh.getRepository(api);
    await gh.postReview(api, 3, { event: 'COMMENT', body: 'b', comments: [] } as never);
    // only the review post counts as a write
    expect(gh.writes).toEqual([{ method: 'postReview', repo: 'acme/api' }]);
  });

  it('AC-21: default behaviour is unchanged without options', async () => {
    const gh = new MockGitHubClient();
    await gh.openPullRequest(api, { title: 't', body: 'b', head: 'devdigest/ci', base: 'main' });
    // the mock still answers an opened PR on its head branch
    await expect(gh.findOpenPr(api, 'devdigest/ci')).resolves.toEqual({
      url: 'https://github.com/mock/mock/pull/1',
      number: 1,
    });
  });
});
