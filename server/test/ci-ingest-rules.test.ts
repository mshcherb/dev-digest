/** Pure ingest rules (AC-35 … AC-50, AC-86, AC-88, AC-103, NFR-03) and the text cleaner (AC-42). */
import { describe, expect, it } from 'vitest';
import {
  RULES,
  RefreshBudget,
  checkArtifact,
  checkRunMetadata,
  classifyConclusion,
  jobUrlFrom,
  linkInstallation,
  noArtifactError,
  prNumberFor,
  rejectedError,
  runKey,
  selectNewRuns,
  type IngestArtifact,
  type IngestRun,
} from '../src/modules/ci/domain/ingest-rules.js';
import { cleanDeep, cleanText } from '../src/modules/ci/domain/text-clean.js';

const run = (over: Partial<IngestRun> = {}): IngestRun => ({
  id: 100,
  attempt: 1,
  event: 'pull_request',
  path: '.github/workflows/devdigest-review.yml',
  headSha: 'abc123',
  conclusion: 'success',
  startedAt: new Date('2026-12-25T10:00:00Z'),
  htmlUrl: 'https://github.com/acme/api/actions/runs/100',
  repositoryId: 4242,
  headRepositoryId: 4242,
  pullNumbers: [7],
  ...over,
});

const artifact = (over: Partial<IngestArtifact> = {}): IngestArtifact => ({
  status: 'succeeded',
  error: null,
  repo_id: 4242,
  pr_number: 7,
  commit_sha: 'abc123',
  run_id: 100,
  run_attempt: 1,
  agent: 'Reviewer',
  agent_slug: 'reviewer',
  agent_version: 1,
  provider: 'openrouter',
  model: 'm',
  runner_version: '1.0.0',
  dependencies: null,
  verdict: 'approve',
  score: 90,
  blockers: 0,
  findings_count: 0,
  critical: 0,
  warning: 0,
  suggestion: 0,
  tokens_in: 1,
  tokens_out: 1,
  cost_usd: 0.01,
  duration_ms: 10,
  findings: [],
  ...over,
});

const installation = { repoGithubId: 4242, agentSlug: 'reviewer' };

const inst = (id: string, mergedAt: string | null, workflowVersion = 1) => ({
  id,
  mergedAt: mergedAt === null ? null : new Date(mergedAt),
  workflowVersion,
});

describe('selectNewRuns', () => {
  it('AC-46: a queued or in-progress run (no conclusion) is left out', () => {
    const picked = selectNewRuns([run({ id: 1, conclusion: null }), run({ id: 2 })], new Set());
    // only the completed run is considered
    expect(picked.map((r) => r.id)).toEqual([2]);
  });

  it('AC-35: known attempts are skipped, a new attempt of a known run is not, newest first', () => {
    const known = new Set([runKey(1, 1)]);
    const picked = selectNewRuns(
      [
        run({ id: 1, attempt: 1, startedAt: new Date('2026-12-25T09:00:00Z') }),
        run({ id: 1, attempt: 2, startedAt: new Date('2026-12-25T09:30:00Z') }),
        run({ id: 3, startedAt: new Date('2026-12-25T11:00:00Z') }),
      ],
      known,
    );
    // run 1 attempt 1 is known; the rest come newest first
    expect(picked.map((r) => `${r.id}:${r.attempt}`)).toEqual(['3:1', '1:2']);
  });
});

describe('RefreshBudget', () => {
  it('NFR-03: 30 listings and 20 downloads hold over 3 repositories of 30 runs each', () => {
    const budget = new RefreshBudget();
    let listed = 0;
    let downloaded = 0;
    for (let repo = 0; repo < 3; repo++) {
      for (let i = 0; i < 30; i++) {
        if (!budget.takeListing()) break;
        listed++;
        if (budget.takeDownload()) downloaded++;
      }
    }
    // the limits are shared by the repositories, not per repository
    expect({ listed, downloaded }).toEqual({ listed: 30, downloaded: 20 });
  });
});

describe('classifyConclusion', () => {
  it('AC-86: skipped lists no artifacts and becomes a seen record', () => {
    // no listing for a skipped run
    expect(classifyConclusion('skipped')).toEqual({ listArtifacts: false, withoutResult: 'seen' });
  });

  it('AC-86: success and cancelled list artifacts and become seen without a result', () => {
    // seen, never a failed row
    expect([classifyConclusion('success'), classifyConclusion('cancelled')]).toEqual([
      { listArtifacts: true, withoutResult: 'seen' },
      { listArtifacts: true, withoutResult: 'seen' },
    ]);
  });

  it('AC-45: failure and timed_out become a failed row without a result', () => {
    // failed row
    expect([classifyConclusion('failure').withoutResult, classifyConclusion('timed_out').withoutResult]).toEqual([
      'failed',
      'failed',
    ]);
  });

  it('AC-86: any other conclusion is seen with no call', () => {
    // neutral, stale and the like are remembered and not listed
    expect(classifyConclusion('neutral')).toEqual({ listArtifacts: false, withoutResult: 'seen' });
  });

  it('AC-45: the stored texts name the rule or the conclusion', () => {
    // exact wording of the spec
    expect([noArtifactError('timed_out'), rejectedError(RULES.sha)]).toEqual([
      'No result artifact (conclusion: timed_out)',
      `Rejected by ingest: ${RULES.sha}`,
    ]);
  });
});

describe('checkRunMetadata', () => {
  it('AC-36: the good run passes', () => {
    // no rule broken
    expect(checkRunMetadata(run(), installation)).toBeNull();
  });

  it.each([
    ['repository id', run({ repositoryId: 1, headRepositoryId: 1 }), RULES.repository],
    ['head repository id (a fork)', run({ headRepositoryId: 999 }), RULES.headRepository],
    ['head repository missing', run({ headRepositoryId: null }), RULES.headRepository],
    ['event', run({ event: 'workflow_dispatch' }), RULES.event],
    ['path', run({ path: '.github/workflows/other.yml' }), RULES.path],
  ])('AC-36: a wrong %s breaks only that rule', (_name, r, rule) => {
    // exactly the one rule
    expect(checkRunMetadata(r, installation)).toBe(rule);
  });
});

describe('linkInstallation', () => {
  const list = [inst('v1', '2026-12-20T10:00:00Z', 1), inst('v2', '2026-12-25T09:00:00Z', 2), inst('never', null, 3)];

  it('AC-50: a run after the second merge links to version 2', () => {
    // v2 merged at 09:00, the run started at 10:00
    expect(linkInstallation(run(), list)?.id).toBe('v2');
  });

  it('AC-50: a run between two merges links to the earlier one', () => {
    // v1 merged on the 20th, v2 not yet
    expect(linkInstallation(run({ startedAt: new Date('2026-12-22T00:00:00Z') }), list)?.id).toBe('v1');
  });

  it('AC-50: a run before any merge links to nothing, the rule is "no matching installation"', () => {
    // nothing merged before the 19th
    expect(linkInstallation(run({ startedAt: new Date('2026-12-19T00:00:00Z') }), list)).toBeNull();
    expect(RULES.noInstallation).toBe('no matching installation');
  });

  it('AC-50: a merge at the very second the run started still links', () => {
    // merged_at <= started_at
    expect(linkInstallation(run({ startedAt: new Date('2026-12-25T09:00:00Z') }), list)?.id).toBe('v2');
  });
});

describe('checkArtifact', () => {
  it('AC-36: the good artifact passes, also after the agent was renamed (the slug is the stored one)', () => {
    // nothing broken; the artifact name is not compared
    expect(checkArtifact(artifact({ agent: 'Renamed' }), run(), installation)).toBeNull();
  });

  it.each([
    ['commit SHA', artifact({ commit_sha: 'other' }), RULES.sha],
    ['repository id', artifact({ repo_id: 1 }), RULES.artifactRepository],
    ['run id', artifact({ run_id: 5 }), RULES.runId],
    ['attempt', artifact({ run_attempt: 2 }), RULES.attempt],
    ['agent slug', artifact({ agent_slug: 'other' }), RULES.slug],
    ['a missing field of a succeeded result', artifact({ commit_sha: null }), RULES.sha],
  ])('AC-36: a wrong %s breaks only that rule', (_name, a, rule) => {
    // exactly the one rule
    expect(checkArtifact(a, run(), installation)).toBe(rule);
  });

  it('AC-103: a PR number outside the run list is rejected, one in the list passes, an empty list is not checked', () => {
    // 8 is not 7; 7 is; an empty list lets any number through
    expect([
      checkArtifact(artifact({ pr_number: 8 }), run(), installation),
      checkArtifact(artifact({ pr_number: 7 }), run({ pullNumbers: [3, 7] }), installation),
      checkArtifact(artifact({ pr_number: 8 }), run({ pullNumbers: [] }), installation),
    ]).toEqual([RULES.pullRequest, null, null]);
  });

  it('AC-36: a failed artifact with null fields is not a mismatch, but a wrong value still is', () => {
    const failed = artifact({ status: 'failed', commit_sha: null, repo_id: null, run_id: null, run_attempt: null, agent_slug: null, pr_number: null });
    // nulls pass for a failed result; a wrong SHA does not
    expect([
      checkArtifact(failed, run(), installation),
      checkArtifact({ ...failed, commit_sha: 'other' }, run(), installation),
    ]).toEqual([null, RULES.sha]);
  });
});

describe('jobUrlFrom and prNumberFor', () => {
  it('AC-88: only an https://github.com/ link is kept', () => {
    // github.com kept, other host and scheme dropped
    expect([
      jobUrlFrom(run()),
      jobUrlFrom(run({ htmlUrl: 'https://evil.example/actions/runs/1' })),
      jobUrlFrom(run({ htmlUrl: 'javascript:alert(1)' })),
      jobUrlFrom(run({ htmlUrl: 'https://github.com.evil.example/x' })),
    ]).toEqual(['https://github.com/acme/api/actions/runs/100', null, null, null]);
  });

  it('AC-37: the PR number is the artifact\'s when accepted, else the first of the run, else null', () => {
    // artifact first, then the run list, then null
    expect([
      prNumberFor(run({ pullNumbers: [3] }), artifact({ pr_number: 3 })),
      prNumberFor(run({ pullNumbers: [3, 4] })),
      prNumberFor(run({ pullNumbers: [] })),
      prNumberFor(run({ pullNumbers: [] }), artifact({ pr_number: null })),
    ]).toEqual([3, 3, null, null]);
  });
});

describe('cleanText', () => {
  it('AC-42: NUL is dropped and a lone surrogate is replaced, a valid pair stays', () => {
    // NUL gone, lone high surrogate becomes U+FFFD, the emoji pair is untouched
    expect(cleanText('a\u0000b\ud83dc 😀')).toBe('ab\ufffdc 😀');
  });

  it('AC-42: cleanDeep cleans nested strings and keys and leaves other values', () => {
    // every string of the document, keys too
    expect(cleanDeep({ 'k\u0000': ['x\ud83d', 1, null, { y: 'z\u0000' }], n: 2 })).toEqual({
      k: ['x\ufffd', 1, null, { y: 'z' }],
      n: 2,
    });
  });
});
