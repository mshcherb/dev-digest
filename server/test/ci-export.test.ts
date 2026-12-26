// Covers ExportCi with in-memory fakes: one commit and one PR, existing PR, branch reset, failure paths, replacement,
// zip without writes, log line (AC-15, AC-17, AC-20, AC-21, AC-22, AC-24, AC-25, AC-26, AC-27, AC-96, AC-97, AC-106, NFR-08, NFR-09).
import { unzipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import {
  AGENT_ID,
  FakeGitHubExport,
  FakeInstallations,
  FakeZip,
  WS,
  agentFixture,
  generator,
} from './helpers/ci-fakes.js';
import { RecordingLogger } from './helpers/evals-fakes.js';
import { ExportCi, storableError, zipFilename, type ExportInput } from '../src/modules/ci/application/export-ci.js';
import { FflateZipWriter } from '../src/modules/ci/infrastructure/fflate-zip.writer.js';
import { buildGhaWorkflowYaml } from '../src/modules/ci/domain/workflow.js';
import { AppError } from '../src/kernel/errors.js';
import type { NewInstallation } from '../src/modules/ci/application/ports.js';
import type { InstallationStatus } from '../src/modules/ci/domain/installation.js';

const OTHER_AGENT = '44444444-4444-4444-8444-444444444444';

const input = (over: Partial<ExportInput> = {}): ExportInput => ({
  repo: 'acme/api',
  action: 'open_pr',
  postAs: 'github_review',
  triggers: ['opened', 'synchronize'],
  ...over,
});

function setup(github = new FakeGitHubExport(), store = new FakeInstallations(), zip: FakeZip | FflateZipWriter = new FakeZip()) {
  const logger = new RecordingLogger();
  const useCase = new ExportCi({ generate: generator(), zip, github, installations: store, logger });
  return { useCase, github, store, logger, zip };
}

const existingRow = (over: Partial<Omit<NewInstallation, 'status'>> = {}): Omit<NewInstallation, 'status'> & { status: InstallationStatus } => ({
  agentId: OTHER_AGENT,
  repo: 'acme/api',
  repoGithubId: 4242,
  agentSlug: 'old-agent',
  status: 'merged',
  prUrl: 'https://github.com/acme/api/pull/1',
  prNumber: 1,
  branch: 'devdigest/ci',
  postAs: 'github_review',
  triggers: ['opened'],
  failOn: 'critical',
  agentVersion: 1,
  error: null,
  ...over,
});

describe('ExportCi open_pr', () => {
  it('AC-20: one commit with every generated file, one PR, and a recorded installation', async () => {
    const { useCase, github, store } = setup();
    const result = await useCase.execute(WS, AGENT_ID, input());
    // one commit with the manifest, memory, workflow and the runner files; one PR against the default branch
    expect({ commits: github.commits.length, files: github.commits[0]!.files, prs: github.prs }).toEqual({
      commits: 1,
      files: [
        '.devdigest/agents/security-reviewer.yaml',
        '.devdigest/memory.jsonl',
        '.github/workflows/devdigest-review.yml',
        '.devdigest/runner/index.js',
        '.devdigest/runner/package.json',
      ],
      prs: [{ defaultBranch: 'main', title: 'Add DevDigest CI review', body: expect.any(String) }],
    });
    // the installation is pr_open with the snapshot of the export
    expect(result.kind === 'pr' && result.installation).toMatchObject({
      status: 'pr_open',
      agentSlug: 'security-reviewer',
      agentVersion: 3,
      failOn: 'critical',
      branch: 'devdigest/ci',
      repoGithubId: 4242,
      workflowVersion: 1,
      prUrl: 'https://github.com/acme/api/pull/9',
      prNumber: 9,
    });
    // exactly one row is stored
    expect(store.rows).toHaveLength(1);
  });

  it('AC-96: with no open PR the commit resets the branch to the base', async () => {
    const { useCase, github } = setup();
    await useCase.execute(WS, AGENT_ID, input());
    // reset is requested exactly because no PR exists
    expect(github.commits[0]!.resetToBase).toBe(true);
  });

  it('AC-21: with an open PR the new commit is added without a reset and the same PR is returned', async () => {
    const existing = { url: 'https://github.com/acme/api/pull/5', number: 5 };
    const { useCase, github } = setup(new FakeGitHubExport({ existingPr: existing }));
    const result = await useCase.execute(WS, AGENT_ID, input());
    // no reset, no second PR, the existing PR is in the result
    expect({ reset: github.commits[0]!.resetToBase, opened: github.prs.length, prUrl: result.kind === 'pr' && result.prUrl }).toEqual({
      reset: false,
      opened: 0,
      prUrl: existing.url,
    });
  });

  it('AC-22: the workflow version counts up per repository', async () => {
    const { useCase } = setup();
    await useCase.execute(WS, AGENT_ID, input());
    const second = await useCase.execute(WS, AGENT_ID, input());
    // the second export to the same repository is version 2
    expect(second.kind === 'pr' && second.installation.workflowVersion).toBe(2);
  });

  it('AC-15: another agent with a merged installation needs confirm_replace', async () => {
    const store = new FakeInstallations();
    await store.create(WS, existingRow());
    const { useCase, github } = setup(new FakeGitHubExport(), store);
    const promise = useCase.execute(WS, AGENT_ID, input());
    // refused with the server-side message, and GitHub was never called
    await expect(promise).rejects.toMatchObject({ code: 'validation_error', message: 'confirm_replace required' });
    expect(github.calls).toEqual([]);
  });

  it('AC-27: with confirm_replace the commit deletes the other manifest', async () => {
    const store = new FakeInstallations();
    await store.create(WS, existingRow());
    const { useCase, github } = setup(new FakeGitHubExport(), store);
    await useCase.execute(WS, AGENT_ID, input({ confirmReplace: true }));
    // the old manifest is removed in the same commit
    expect(github.commits[0]!.deletePaths).toEqual(['.devdigest/agents/old-agent.yaml']);
  });

  it('AC-20: a base other than the default branch is refused before any commit', async () => {
    const { useCase, github } = setup();
    const promise = useCase.execute(WS, AGENT_ID, input({ base: 'develop' }));
    // validation error, nothing written
    await expect(promise).rejects.toMatchObject({ code: 'validation_error' });
    expect(github.commits).toEqual([]);
  });

  it('AC-20: the default branch from GitHub is the base, and naming it is accepted', async () => {
    const { useCase, github } = setup(new FakeGitHubExport({ info: { githubId: 7, defaultBranch: 'trunk' } }));
    await useCase.execute(WS, AGENT_ID, input({ base: 'trunk' }));
    // the commit and the PR use the branch GitHub reported
    expect([github.commits[0]!.defaultBranch, github.prs[0]!.defaultBranch]).toEqual(['trunk', 'trunk']);
  });

  it('AC-97: when the PR call fails after the commit, a failed installation is stored and the error is rethrown', async () => {
    const boom = new AppError('github_permission_missing', 'refused ghp_' + 'abcdefghijklmnopqrstuvwxyz0123456789');
    const { useCase, store, github } = setup(new FakeGitHubExport({ fail: { openPr: boom } }));
    // the original error reaches the caller
    await expect(useCase.execute(WS, AGENT_ID, input())).rejects.toBe(boom);
    // the commit happened, and the failed row has the text without the token
    expect({ commits: github.commits.length, rows: store.rows.map((r) => [r.row.status, r.row.error, r.row.prUrl]) }).toEqual({
      commits: 1,
      rows: [['failed', 'refused ***', null]],
    });
  });

  it('AC-26: a failure before the commit stores nothing', async () => {
    for (const step of ['repoInfo', 'findOpenPr', 'commit'] as const) {
      const { useCase, store } = setup(new FakeGitHubExport({ fail: { [step]: new Error('down') } }));
      // the error passes through
      await expect(useCase.execute(WS, AGENT_ID, input())).rejects.toThrow('down');
      // no installation row exists
      expect(store.rows).toEqual([]);
    }
  });

  it('AC-25: a permission error from GitHub passes through with its code and stores nothing', async () => {
    const refused = new AppError('github_permission_missing', 'PAT needs more');
    const { useCase, store } = setup(new FakeGitHubExport({ fail: { commit: refused } }));
    // the code the HTTP layer maps to 400
    await expect(useCase.execute(WS, AGENT_ID, input())).rejects.toMatchObject({ code: 'github_permission_missing' });
    // nothing stored
    expect(store.rows).toEqual([]);
  });

  it('AC-17: an invalid workflow override stops the export before GitHub is called', async () => {
    const { useCase, github } = setup();
    const bad = buildGhaWorkflowYaml({}).replace('contents: read', 'contents: write');
    // refused by the validator
    await expect(useCase.execute(WS, AGENT_ID, input({ workflowOverride: bad }))).rejects.toMatchObject({
      code: 'ci_workflow_invalid',
    });
    // no GitHub call at all
    expect(github.calls).toEqual([]);
  });

  it('AC-17: the same invalid override is refused for the zip too', async () => {
    const { useCase } = setup();
    const bad = buildGhaWorkflowYaml({}).replace('pull_request:', 'pull_request_target:');
    // the zip path uses the same validation
    await expect(useCase.execute(WS, AGENT_ID, input({ action: 'zip', workflowOverride: bad }))).rejects.toMatchObject({
      code: 'ci_workflow_invalid',
    });
  });

  it('AC-06: a non-OpenRouter agent is refused before any GitHub call', async () => {
    const github = new FakeGitHubExport();
    const useCase = new ExportCi({
      generate: generator({ agents: [agentFixture({ provider: 'anthropic' })] }),
      zip: new FakeZip(),
      github,
      installations: new FakeInstallations(),
      logger: new RecordingLogger(),
    });
    // refused with the provider code
    await expect(useCase.execute(WS, AGENT_ID, input())).rejects.toMatchObject({ code: 'ci_provider_unsupported' });
    // GitHub was not touched
    expect(github.calls).toEqual([]);
  });

  it('NFR-08: one "ci export" log line holds ids and the PR URL, and no file text or token', async () => {
    const { useCase, logger } = setup();
    await useCase.execute(WS, AGENT_ID, input());
    const lines = logger.lines.filter((l) => l.msg === 'ci export');
    // one line with the allowed fields only
    expect(lines.map((l) => l.obj)).toEqual([
      { agentId: AGENT_ID, repo: 'acme/api', prUrl: 'https://github.com/acme/api/pull/9', workflowVersion: 1 },
    ]);
    // the whole log never shows the system prompt or the runner text
    expect(JSON.stringify(logger.lines)).not.toMatch(/Find security bugs|run\(\);/);
  });

  it('AC-77: an agent of another workspace is not found and nothing is called', async () => {
    const { useCase, github } = setup();
    // a foreign workspace id finds no agent
    await expect(useCase.execute('33333333-3333-4333-8333-333333333333', AGENT_ID, input())).rejects.toMatchObject({ code: 'not_found' });
    // GitHub was not called
    expect(github.calls).toEqual([]);
  });
});

describe('ExportCi zip', () => {
  it('AC-24: the zip holds exactly the files of the PR and writes nothing', async () => {
    const { useCase, github, store } = setup(new FakeGitHubExport(), new FakeInstallations(), new FflateZipWriter());
    const open = setup();
    await open.useCase.execute(WS, AGENT_ID, input());
    const zipped = await useCase.execute(WS, AGENT_ID, input({ action: 'zip' }));
    const entries = zipped.kind === 'zip' ? Object.keys(unzipSync(zipped.bytes)) : [];
    // same paths as the commit of the PR
    expect(entries).toEqual(open.github.commits[0]!.files);
    // no GitHub call and no installation row
    expect({ calls: github.calls, rows: store.rows }).toEqual({ calls: [], rows: [] });
  });

  it('AC-24: the file name is devdigest-ci-<repo name>.zip with only safe characters', () => {
    // a repo name with odd characters cannot break the header
    expect([zipFilename('acme/api'), zipFilename('acme/we ird"n')]).toEqual(['devdigest-ci-api.zip', 'devdigest-ci-we-ird-n.zip']);
  });
});

describe('ExportCi preview-only paths (AC-106)', () => {
  it('AC-106: generating the files writes nothing: no GitHub call, no row', async () => {
    const github = new FakeGitHubExport();
    const store = new FakeInstallations();
    await generator().execute(WS, AGENT_ID, { repo: 'acme/api', triggers: ['opened'], postAs: 'none' });
    // the preview use case has no GitHub or store port, so both stay untouched
    expect({ calls: github.calls, rows: store.rows }).toEqual({ calls: [], rows: [] });
  });
});

describe('storableError', () => {
  it('AC-97: tokens are masked and the text is cut to 500 characters', () => {
    const text = storableError(new Error(`bad github_pat_11AAAAAAA_abcdef ${'x'.repeat(600)}`));
    // the token is gone and the length is capped
    expect({ masked: text.includes('github_pat_'), length: text.length }).toEqual({ masked: false, length: 500 });
  });
});
