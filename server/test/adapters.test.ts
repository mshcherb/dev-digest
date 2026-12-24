// Covers:
// - mock git/GitHub/index/embedder adapters return deterministic shapes without network
// - MockGitHubClient CI reads (runs, artifacts, zips, PR state, repository), reads recording, zip size limit, committed[] extras, PR numbers
// - AC-50: MockGitHubClient.getPullRequestState passes a configured mergedAt through and defaults to { open, merged:false, mergedAt:null }
// - SR-2 / AC-96: MockGitHubClient.commitFiles with resetToBase rejects on the base, on branch === base and on a non-devdigest/ branch; devdigest/ci and non-reset commits still work
// - structured review pipeline from the mock LLM through grounding
import { describe, it, expect } from 'vitest';
import { GitHubArtifactError } from '../src/adapters/github/artifact-error.js';
import { Review } from '@devdigest/shared';
import {
  MockLLMProvider,
  MockGitClient,
  MockGitHubClient,
  MockCodeIndex,
  MockEmbedder,
} from '../src/adapters/mocks.js';
import { assemblePrompt } from '../src/platform/prompt.js';
import { groundFindings } from '../src/platform/grounding.js';
import { estimateCost } from '../src/adapters/llm/pricing.js';

describe('mock adapters (no network)', () => {
  it('MockGitClient.diff parses into hunks with new line numbers', async () => {
    const git = new MockGitClient();
    const diff = await git.diff();
    expect(diff.files[0]!.path).toBe('src/config.ts');
    expect(diff.files[0]!.hunks[0]!.newLineNumbers.length).toBeGreaterThan(0);
  });

  it('MockGitHubClient records posted reviews and opened PRs', async () => {
    const gh = new MockGitHubClient();
    await gh.postReview({ owner: 'a', name: 'b' }, 482, { body: 'x', event: 'COMMENT' });
    expect(gh.posted).toHaveLength(1);
    const { url } = await gh.openPullRequest({ owner: 'a', name: 'b' }, {
      title: 't',
      head: 'h',
      base: 'main',
      body: 'b',
    });
    expect(url).toContain('github.com');
  });

  it('MockCodeIndex + MockEmbedder return deterministic shapes', async () => {
    const ci = new MockCodeIndex();
    expect((await ci.symbols({ owner: 'a', name: 'b' }))[0]!.name).toBe('rateLimit');
    const emb = await new MockEmbedder().embed(['a', 'b']);
    expect(emb[0]!).toHaveLength(1536);
  });
});

describe('MockGitHubClient CI reads and writes', () => {
  const repo = { owner: 'acme', name: 'api' };
  const run = {
    id: 99,
    attempt: 1,
    event: 'pull_request',
    path: '.github/workflows/devdigest-review.yml',
    headSha: 'abc',
    conclusion: 'success',
    startedAt: '2026-12-01T10:00:00Z',
    htmlUrl: 'https://github.com/acme/api/actions/runs/99',
    repositoryId: 11,
    headRepositoryId: 11,
    pullNumbers: [5],
  };
  const artifact = { id: 7, name: 'devdigest-result', sizeBytes: 4, digest: null, expired: false };

  it('AC-35: serves configured runs, artifacts, zips, PR state and repository, and records every read', async () => {
    const zip = new Uint8Array([1, 2, 3, 4]);
    const gh = new MockGitHubClient({
      repository: { githubId: 11, defaultBranch: 'trunk' },
      workflowRuns: { 'devdigest-review.yml': [run] },
      artifacts: { 99: [artifact] },
      zips: { 7: zip },
      prStates: { 'acme/api#5': { state: 'closed', merged: true, mergedAt: '2026-12-20T10:00:00Z' } },
    });
    expect(await gh.getRepository(repo)).toEqual({ githubId: 11, defaultBranch: 'trunk' });
    expect(await gh.listCompletedWorkflowRuns(repo, 'devdigest-review.yml', { perPage: 30 })).toEqual({
      found: true,
      runs: [run],
    });
    expect(await gh.listRunArtifacts(repo, 99)).toEqual([artifact]);
    expect(Array.from(await gh.downloadArtifactZip(repo, 7, { maxBytes: 4 }))).toEqual([1, 2, 3, 4]);
    expect(await gh.getPullRequestState(repo, 5)).toEqual({
      state: 'closed',
      merged: true,
      mergedAt: '2026-12-20T10:00:00Z',
    });
    expect(gh.reads.map((r) => r.method)).toEqual([
      'getRepository',
      'listCompletedWorkflowRuns',
      'listRunArtifacts',
      'downloadArtifactZip',
      'getPullRequestState',
    ]);
    expect(gh.reads.every((r) => (r as { repo: string }).repo === 'acme/api')).toBe(true);
  });

  it('AC-50: a missing prStates key defaults to open, unmerged, mergedAt null; a configured mergedAt null passes through', async () => {
    const gh = new MockGitHubClient({ prStates: { 'acme/api#8': { state: 'closed', merged: false, mergedAt: null } } });
    expect(await gh.getPullRequestState(repo, 99)).toEqual({ state: 'open', merged: false, mergedAt: null });
    expect(await gh.getPullRequestState(repo, 8)).toEqual({ state: 'closed', merged: false, mergedAt: null });
  });

  it('AC-35: an unknown workflow file is found:false and still recorded', async () => {
    const gh = new MockGitHubClient({ workflowRuns: { 'devdigest-review.yml': [run] } });
    expect(await gh.listCompletedWorkflowRuns(repo, 'other.yml', { perPage: 30 })).toEqual({ found: false });
    expect(gh.reads).toHaveLength(1);
  });

  it('NFR-04: a zip over maxBytes throws GitHubArtifactError too_large', async () => {
    const gh = new MockGitHubClient({ zips: { 7: new Uint8Array(5) } });
    const err = await gh.downloadArtifactZip(repo, 7, { maxBytes: 4 }).catch((e) => e);
    expect(err).toBeInstanceOf(GitHubArtifactError);
    expect((err as GitHubArtifactError).problem).toBe('too_large');
    expect((await gh.downloadArtifactZip(repo, 7, { maxBytes: 5 })).byteLength).toBe(5);
  });

  it('AC-27 / AC-96: committed[] keeps deletePaths and resetToBase', async () => {
    const gh = new MockGitHubClient();
    await gh.commitFiles(repo, {
      branch: 'devdigest/ci',
      base: 'main',
      message: 'm',
      files: [],
      deletePaths: ['a.yml'],
      resetToBase: true,
    });
    expect(gh.committed[0]).toMatchObject({ deletePaths: ['a.yml'], resetToBase: true });
  });

  it.each([
    ['main', 'main'],
    ['devdigest/ci', 'devdigest/ci'],
    ['feature/x', 'main'],
  ])('SR-2 / AC-96: resetToBase on branch %s (base %s) rejects and records nothing', async (branch, base) => {
    const gh = new MockGitHubClient();
    await expect(
      gh.commitFiles(repo, { branch, base, message: 'm', files: [], resetToBase: true }),
    ).rejects.toThrow();
    expect(gh.committed).toHaveLength(0);
  });

  it('SR-2 / AC-96: resetToBase on devdigest/ci works, and commits without resetToBase go to any branch', async () => {
    const gh = new MockGitHubClient();
    await gh.commitFiles(repo, { branch: 'devdigest/ci', base: 'main', message: 'm', files: [], resetToBase: true });
    await gh.commitFiles(repo, { branch: 'feature/x', base: 'main', message: 'm', files: [] });
    await gh.commitFiles(repo, { branch: 'main', base: 'main', message: 'm', files: [], resetToBase: false });
    expect(gh.committed.map((c) => c.branch)).toEqual(['devdigest/ci', 'feature/x', 'main']);
  });

  it('R4: openPullRequest and findOpenPr return a number', async () => {
    const gh = new MockGitHubClient();
    const opened = await gh.openPullRequest(repo, { title: 't', head: 'devdigest/ci', base: 'main', body: 'b' });
    expect(typeof opened.number).toBe('number');
    const found = await gh.findOpenPr(repo, 'devdigest/ci');
    expect(found).toEqual({ url: opened.url, number: opened.number });
    expect(await gh.findOpenPr(repo, 'nope')).toBeNull();
  });
});

describe('structured review pipeline (mock LLM → grounding)', () => {
  it('runs assemble → completeStructured(Review) → groundFindings end-to-end', async () => {
    // a fixture review where one finding is grounded and one is hallucinated
    const fixture = {
      verdict: 'request_changes',
      summary: 'secret key committed',
      score: 38,
      findings: [
        {
          id: 'f1',
          severity: 'CRITICAL',
          category: 'security',
          title: 'Hardcoded Stripe secret key',
          file: 'src/config.ts',
          start_line: 11,
          end_line: 11,
          rationale: 'sk_live in diff',
          confidence: 0.98,
          kind: 'finding',
        },
        {
          id: 'f-hallucinated',
          severity: 'WARNING',
          category: 'bug',
          title: 'phantom finding on a line not in the diff',
          file: 'src/config.ts',
          start_line: 999,
          end_line: 999,
          rationale: 'not real',
          confidence: 0.3,
          kind: 'finding',
        },
      ],
    };
    const llm = new MockLLMProvider('openai', { structured: fixture });
    const git = new MockGitClient();
    const diff = await git.diff();

    const { messages } = assemblePrompt({
      system: 'security reviewer',
      diff: diff.raw,
      task: 'Review PR #482',
    });
    const result = await llm.completeStructured({
      model: 'gpt-4.1',
      schema: Review,
      schemaName: 'Review',
      messages,
    });
    expect(result.data.findings).toHaveLength(2);

    const grounded = groundFindings(result.data.findings, diff);
    expect(grounded.kept).toHaveLength(1); // the real one survives
    expect(grounded.kept[0]!.id).toBe('f1');
    expect(grounded.dropped[0]!.finding.id).toBe('f-hallucinated');
    expect(llm.calls.find((c) => c.method === 'completeStructured')).toBeTruthy();
  });
});

describe('pricing / cost discipline', () => {
  it('estimates cost for known models and returns null for unknown', () => {
    expect(estimateCost('gpt-4o-mini', 1_000_000, 0)).toBeCloseTo(0.15, 5);
    expect(estimateCost('some-future-model', 1000, 1000)).toBeNull();
  });
});
