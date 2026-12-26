// Covers the export gateway (branch and base pinned, error mapping, adapter guard) and the zip writer
// (AC-20, AC-21, AC-24, AC-25, AC-26, AC-96, NFR-09).
import { unzipSync, strFromU8 } from 'fflate';
import { describe, expect, it } from 'vitest';
import { MockGitHubClient } from '../src/adapters/mocks.js';
import { PR_TITLE } from '../src/modules/ci/application/export-ci.js';
import { GitHubExportGateway, GITHUB_PERMISSION_MESSAGE } from '../src/modules/ci/infrastructure/github-export.gateway.js';
import { FflateZipWriter } from '../src/modules/ci/infrastructure/fflate-zip.writer.js';

const repo = { owner: 'acme', name: 'api' };
const files = [{ path: 'a.txt', contents: 'A' }];

const httpError = (status: number) => Object.assign(new Error(`HTTP ${status} secret-detail`), { status });

describe('GitHubExportGateway', () => {
  it('AC-20: the commit goes to devdigest/ci with the default branch as base, whatever the caller meant', async () => {
    const mock = new MockGitHubClient();
    const gateway = new GitHubExportGateway(async () => mock);
    // a caller cannot name the branch: the input type has no branch, and extra fields are ignored
    await gateway.commit({
      repo,
      defaultBranch: 'trunk',
      message: 'm',
      files,
      deletePaths: [],
      resetToBase: false,
      branch: 'main',
    } as Parameters<typeof gateway.commit>[0]);
    // one commit, on the fixed branch, based on the default branch, no reset
    expect(mock.committed).toEqual([
      { branch: 'devdigest/ci', base: 'trunk', message: 'm', files, deletePaths: [] },
    ]);
  });

  it('AC-96: resetToBase is forwarded only when asked, and the adapter guard still protects the base', async () => {
    const mock = new MockGitHubClient();
    const gateway = new GitHubExportGateway(async () => mock);
    await gateway.commit({ repo, defaultBranch: 'main', message: 'm', files, deletePaths: ['x'], resetToBase: true });
    // the reset flag and the deletes reach the commit
    expect(mock.committed[0]).toMatchObject({ branch: 'devdigest/ci', resetToBase: true, deletePaths: ['x'] });
  });

  it('AC-96: a default branch named like the install branch is refused by the adapter guard', async () => {
    const mock = new MockGitHubClient();
    const gateway = new GitHubExportGateway(async () => mock);
    const promise = gateway.commit({ repo, defaultBranch: 'devdigest/ci', message: 'm', files, deletePaths: [], resetToBase: true });
    // the guard rejects a reset of the base, and nothing is committed
    await expect(promise).rejects.toMatchObject({ name: 'GitHubResetBranchError' });
  });

  it('AC-20: the PR is opened from devdigest/ci against the default branch with the fixed title', async () => {
    const mock = new MockGitHubClient();
    const gateway = new GitHubExportGateway(async () => mock);
    const pr = await gateway.openPr({ repo, defaultBranch: 'trunk', title: PR_TITLE, body: 'b' });
    // head is the install branch, base the default branch
    expect({ pr, opened: mock.openedPrs }).toEqual({
      pr: { url: 'https://github.com/mock/mock/pull/1', number: 1 },
      opened: [{ title: 'Add DevDigest CI review', head: 'devdigest/ci', base: 'trunk', body: 'b' }],
    });
  });

  it('AC-21: findOpenPr looks up the install branch only', async () => {
    const existing = { url: 'https://github.com/acme/api/pull/5', number: 5 };
    const mock = new MockGitHubClient({ openPrs: { 'devdigest/ci': existing, other: { url: 'u', number: 6 } } });
    const gateway = new GitHubExportGateway(async () => mock);
    // the PR of the install branch comes back
    await expect(gateway.findOpenPr(repo)).resolves.toEqual(existing);
  });

  it('AC-25: 403, 404 and 422 on any call become github_permission_missing with the PAT message', async () => {
    for (const status of [403, 404, 422]) {
      const mock = new MockGitHubClient({
        failures: {
          getRepository: () => httpError(status),
          findOpenPr: () => httpError(status),
          commitFiles: () => httpError(status),
          openPullRequest: () => httpError(status),
        },
      });
      const gateway = new GitHubExportGateway(async () => mock);
      const calls = [
        () => gateway.repoInfo(repo),
        () => gateway.findOpenPr(repo),
        () => gateway.commit({ repo, defaultBranch: 'main', message: 'm', files, deletePaths: [], resetToBase: false }),
        () => gateway.openPr({ repo, defaultBranch: 'main', title: 't', body: 'b' }),
      ];
      for (const call of calls) {
        // each call answers the permission error; the raw GitHub text is not leaked
        await expect(call()).rejects.toMatchObject({ code: 'github_permission_missing', message: GITHUB_PERMISSION_MESSAGE });
      }
    }
  });

  it('AC-26: a missing token or a network error keeps its own error', async () => {
    const missingToken = Object.assign(new Error('no token'), { code: 'github_unavailable' });
    const network = new Error('ECONNRESET');
    const noClient = new GitHubExportGateway(async () => {
      throw missingToken;
    });
    // the missing token is not turned into a permission error
    await expect(noClient.repoInfo(repo)).rejects.toBe(missingToken);
    const mock = new MockGitHubClient({ failures: { getRepository: () => network } });
    // a network failure is passed through as it is
    await expect(new GitHubExportGateway(async () => mock).repoInfo(repo)).rejects.toBe(network);
  });

  it('AC-26: a 500 from GitHub is not a permission problem', async () => {
    const boom = httpError(500);
    const mock = new MockGitHubClient({ failures: { getRepository: () => boom } });
    // server errors keep their own error
    await expect(new GitHubExportGateway(async () => mock).repoInfo(repo)).rejects.toBe(boom);
  });
});

describe('FflateZipWriter', () => {
  it('AC-24: the zip round-trips with the same paths and contents, in the given order', () => {
    const input = [
      { path: '.devdigest/agents/a.yaml', contents: 'name: a\n' },
      { path: '.devdigest/runner/index.js', contents: 'ünï' },
    ];
    const entries = unzipSync(new FflateZipWriter().zip(input));
    // every file comes back with the same text, in order
    expect(Object.entries(entries).map(([path, bytes]) => ({ path, contents: strFromU8(bytes) }))).toEqual(input);
  });

  it('AC-24: the same files give the same bytes', () => {
    const input = [{ path: 'a', contents: 'x' }];
    const writer = new FflateZipWriter();
    // fixed order and a fixed time make the archive reproducible
    expect(Array.from(writer.zip(input))).toEqual(Array.from(writer.zip(input)));
  });
});
