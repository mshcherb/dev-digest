/**
 * `RefreshCiRuns` over in-memory fakes: budgets, single flight, per-repository errors, expired artifacts, conclusions,
 * PR state and installation links (AC-27, AC-35 … AC-37, AC-44 … AC-51, AC-84, AC-86, AC-102, AC-103, NFR-01, NFR-03,
 * NFR-07, NFR-08).
 */
import { beforeEach, describe, expect, it } from 'vitest';
import { RefreshCiRuns } from '../src/modules/ci/application/refresh-ci-runs.js';
import { RULES, type IngestArtifact, type IngestRun } from '../src/modules/ci/domain/ingest-rules.js';
import { AGENT_ID, FakeArtifactReader, FakeCiRunStore, FakeInstallations, FakeIngestGitHub, WS } from './helpers/ci-fakes.js';
import { RecordingLogger } from './helpers/evals-fakes.js';

const NOW = new Date('2026-12-25T12:00:00Z');
const OTHER_AGENT = '33333333-3333-4333-8333-333333333333';

const runOf = (id: number, over: Partial<IngestRun> = {}): IngestRun => ({
  id,
  attempt: 1,
  event: 'pull_request',
  path: '.github/workflows/devdigest-review.yml',
  headSha: 'sha1',
  conclusion: 'success',
  // newer ids are newer runs
  startedAt: new Date(Date.UTC(2026, 11, 25, 10, 0, 0) + id * 1000),
  htmlUrl: `https://github.com/acme/api/actions/runs/${id}`,
  repositoryId: 4242,
  headRepositoryId: 4242,
  pullNumbers: [7],
  ...over,
});

const artifactFor = (runId: number, over: Partial<IngestArtifact> = {}): IngestArtifact => ({
  status: 'succeeded',
  error: null,
  repo_id: 4242,
  pr_number: 7,
  commit_sha: 'sha1',
  run_id: runId,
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
  cost_usd: 0,
  duration_ms: 1,
  findings: [],
  ...over,
});

/** Run `id` has artifact `id + 100000`. */
const withArtifact = (
  hub: FakeIngestGitHub,
  runId: number,
  over: Partial<{ digest: string | null; expired: boolean; name: string }> = {},
) => {
  hub.artifacts[runId] = [{ id: runId + 100_000, name: 'devdigest-result', digest: null, expired: false, ...over }];
};

describe('RefreshCiRuns', () => {
  let installs: FakeInstallations;
  let store: FakeCiRunStore;
  let hub: FakeIngestGitHub;
  let reader: FakeArtifactReader;
  let logger: RecordingLogger;
  let refresh: RefreshCiRuns;

  const build = () =>
    new RefreshCiRuns({ installations: installs, runs: store, github: hub, reader, clock: { now: () => NOW }, logger });

  const install = async (over: Record<string, unknown> = {}) =>
    installs.create(WS, {
      agentId: AGENT_ID,
      repo: 'acme/api',
      repoGithubId: 4242,
      agentSlug: 'reviewer',
      status: 'merged',
      prUrl: 'https://github.com/acme/api/pull/1',
      prNumber: 1,
      branch: 'devdigest/ci',
      postAs: 'github_review',
      triggers: ['opened'],
      failOn: 'critical',
      agentVersion: 1,
      error: null,
      mergedAt: new Date('2026-12-24T00:00:00Z'),
      ...over,
    } as never);

  beforeEach(() => {
    installs = new FakeInstallations();
    store = new FakeCiRunStore();
    hub = new FakeIngestGitHub();
    reader = new FakeArtifactReader((artifactId) => artifactFor(artifactId - 100_000));
    logger = new RecordingLogger();
    refresh = build();
  });

  it('AC-35: 25 new runs download 20 first and the other 5 on the next refresh', async () => {
    await install();
    const runs = Array.from({ length: 25 }, (_, i) => runOf(i + 1));
    hub.runs['acme/api'] = runs;
    for (const r of runs) withArtifact(hub, r.id);
    const first = await refresh.execute(WS);
    // 20 stored, newest first, each download capped at 1 MB
    expect(first.stored).toBe(20);
    expect(hub.count('download:')).toBe(20);
    expect(hub.calls.filter((c) => c.startsWith('download:'))[0]).toBe(`download:${25 + 100_000}:${1024 * 1024}`);
    hub.calls = [];
    const second = await refresh.execute(WS);
    // the five oldest, and no call for the 20 known runs
    expect(second.stored).toBe(5);
    expect(hub.count('artifacts:')).toBe(5);
  });

  it('NFR-03: over 3 repositories of 30 runs the refresh lists at most 30 artifact sets and downloads at most 20', async () => {
    for (const [i, name] of ['acme/a', 'acme/b', 'acme/c'].entries()) {
      await install({ repo: name, repoGithubId: 100 + i });
      hub.runs[name] = Array.from({ length: 30 }, (_, k) =>
        runOf(i * 1000 + k + 1, { repositoryId: 100 + i, headRepositoryId: 100 + i }),
      );
      for (const r of hub.runs[name]!) withArtifact(hub, r.id);
    }
    reader = new FakeArtifactReader((id) => artifactFor(id - 100_000, { repo_id: 100 }));
    refresh = build();
    const res = await refresh.execute(WS);
    // 3 run listings (one per repository), 20 downloads in total, never more than 30 artifact listings
    expect(hub.count('runs:')).toBe(3);
    expect(hub.count('download:')).toBe(20);
    expect(hub.count('artifacts:')).toBeLessThanOrEqual(30);
    expect(res.repos_checked).toBe(3);
  });

  it('NFR-03: a second refresh over runs that were all seen makes only run listings and PR state reads', async () => {
    for (const [i, name] of ['acme/a', 'acme/b', 'acme/c'].entries()) {
      await install({ repo: name, repoGithubId: 100 + i, status: 'pr_open', prNumber: 1, mergedAt: null });
      hub.runs[name] = Array.from({ length: 30 }, (_, k) =>
        runOf(i * 1000 + k + 1, { conclusion: 'skipped', repositoryId: 100 + i, headRepositoryId: 100 + i }),
      );
    }
    await refresh.execute(WS);
    hub.calls = [];
    await refresh.execute(WS);
    // 3 listings with perPage 30 and 3 PR reads; no artifact, download or other call
    expect(hub.calls.map((c) => c.split(':')[0]).sort()).toEqual(['pr', 'pr', 'pr', 'runs', 'runs', 'runs']);
    expect(hub.calls.filter((c) => c.startsWith('runs:')).every((c) => c.endsWith(':30'))).toBe(true);
  });

  it('AC-35: a failed, closed or replaced installation is not polled', async () => {
    await install({ status: 'failed' });
    await install({ status: 'closed', repoGithubId: 5, repo: 'acme/closed' });
    await install({ status: 'replaced', repoGithubId: 6, repo: 'acme/replaced' });
    const res = await refresh.execute(WS);
    // no repository, no call
    expect(res.repos_checked).toBe(0);
    expect(hub.calls).toEqual([]);
  });

  it('AC-102: two concurrent refreshes of one workspace make one set of calls and get the same result', async () => {
    await install();
    hub.runs['acme/api'] = [runOf(1)];
    withArtifact(hub, 1);
    let open!: () => void;
    hub.gate = new Promise<void>((r) => (open = r));
    const a = refresh.execute(WS);
    const b = refresh.execute(WS);
    open();
    const [ra, rb] = await Promise.all([a, b]);
    // one listing, one download, one stored run; the same answer
    expect(hub.count('runs:')).toBe(1);
    expect(hub.count('download:')).toBe(1);
    expect(ra).toEqual(rb);
    expect(ra.stored).toBe(1);
    // after it ends a new refresh starts again
    await refresh.execute(WS);
    expect(hub.count('runs:')).toBe(2);
  });

  it('AC-48: one repository fails and is named with the Actions permission, the other is still stored', async () => {
    await install();
    await install({ repo: 'acme/web', repoGithubId: 77 });
    hub.failListing['acme/api'] = new Error('Resource not accessible by personal access token');
    hub.runs['acme/web'] = [runOf(9, { repositoryId: 77, headRepositoryId: 77 })];
    withArtifact(hub, 9);
    reader.outcomes[100_009] = { ok: true, artifact: artifactFor(9, { repo_id: 77 }), digest: 'unavailable' };
    const res = await refresh.execute(WS);
    // the error names the repo and the permission; web is stored
    expect(res.errors).toHaveLength(1);
    expect(res.errors[0]).toMatchObject({ repo: 'acme/api' });
    expect(res.errors[0]!.message).toContain('Actions (read) permission');
    expect(res.stored).toBe(1);
  });

  it('AC-84: a missing workflow file is "no runs yet" without an error', async () => {
    await install({ status: 'pr_open', mergedAt: null });
    hub.runs['acme/api'] = null;
    const res = await refresh.execute(WS);
    // checked, nothing stored, no error
    expect(res).toEqual({ repos_checked: 1, stored: 0, skipped: 0, rejected: 0, rejects: [], errors: [] });
  });

  it('AC-49: an expired artifact (flag or 410) is skipped, listed as "artifact expired" and not stored as a run', async () => {
    await install();
    hub.runs['acme/api'] = [runOf(1), runOf(2)];
    withArtifact(hub, 1, { expired: true });
    withArtifact(hub, 2);
    hub.downloads[2 + 100_000] = { ok: false, problem: 'expired' };
    const res = await refresh.execute(WS);
    // both counted as skipped with the reason; no CI run row
    expect(res.skipped).toBe(2);
    expect(res.stored).toBe(0);
    expect(res.rejects).toEqual([
      { repo: 'acme/api', actions_run_id: 2, reason: 'artifact expired' },
      { repo: 'acme/api', actions_run_id: 1, reason: 'artifact expired' },
    ]);
    expect(store.of('failed')).toHaveLength(0);
    // AC-86: remembered, so nothing is asked again
    hub.calls = [];
    await refresh.execute(WS);
    expect(hub.count('artifacts:')).toBe(0);
  });

  it('AC-86: skipped makes no artifact call, success and cancelled without an artifact are seen, nothing is asked twice', async () => {
    await install();
    hub.runs['acme/api'] = [
      runOf(1, { conclusion: 'skipped' }),
      runOf(2, { conclusion: 'success' }),
      runOf(3, { conclusion: 'cancelled' }),
    ];
    const res = await refresh.execute(WS);
    // three seen records, no CI run, no artifact call for the skipped run
    expect(store.of('seen').map((s) => (s.record as { run: IngestRun }).run.id).sort()).toEqual([1, 2, 3]);
    expect(res.skipped).toBe(3);
    expect(hub.calls).not.toContain('artifacts:1');
    hub.calls = [];
    await refresh.execute(WS);
    // the next refresh only lists runs
    expect(hub.calls.filter((c) => !c.startsWith('runs:'))).toEqual([]);
  });

  it('AC-45: failure and timed_out without an artifact become failed rows with the conclusion', async () => {
    await install();
    hub.runs['acme/api'] = [runOf(1, { conclusion: 'failure', pullNumbers: [] }), runOf(2, { conclusion: 'timed_out' })];
    const res = await refresh.execute(WS);
    const rows = store.of('failed').map((s) => s.record as { error: string; prNumber: number | null; run: IngestRun });
    // text with the conclusion; a run without a PR list has no PR number
    expect(rows.find((r) => r.run.id === 2)).toMatchObject({ error: 'No result artifact (conclusion: timed_out)', prNumber: 7 });
    expect(rows.find((r) => r.run.id === 1)).toMatchObject({ error: 'No result artifact (conclusion: failure)', prNumber: null });
    expect(res.stored).toBe(2);
  });

  it.each([
    ['repository id', { repositoryId: 1, headRepositoryId: 1 }, RULES.repository],
    ['head repository (a fork)', { headRepositoryId: 5 }, RULES.headRepository],
    ['event', { event: 'workflow_dispatch' }, RULES.event],
    ['path', { path: '.github/workflows/x.yml' }, RULES.path],
  ])('AC-36: a run with a wrong %s is rejected before any artifact call', async (_n, over, rule) => {
    await install();
    hub.runs['acme/api'] = [runOf(1, over)];
    withArtifact(hub, 1);
    const res = await refresh.execute(WS);
    // failed row with the rule text and no artifact call
    expect(res.rejects).toEqual([{ repo: 'acme/api', actions_run_id: 1, reason: rule }]);
    expect(store.of('failed')[0]!.record).toMatchObject({ error: `Rejected by ingest: ${rule}` });
    expect(hub.count('artifacts:')).toBe(0);
  });

  it.each([
    ['commit SHA', { commit_sha: 'other' }, RULES.sha],
    ['artifact repository id', { repo_id: 1 }, RULES.artifactRepository],
    ['run id', { run_id: 55 }, RULES.runId],
    ['attempt', { run_attempt: 3 }, RULES.attempt],
    ['agent slug', { agent_slug: 'someone' }, RULES.slug],
    ['PR number (AC-103)', { pr_number: 99 }, RULES.pullRequest],
  ])('AC-36: an artifact with a wrong %s is rejected and stored as failed', async (_n, over, rule) => {
    await install();
    hub.runs['acme/api'] = [runOf(1)];
    withArtifact(hub, 1);
    reader.outcomes[100_001] = { ok: true, artifact: artifactFor(1, over), digest: 'unavailable' };
    const res = await refresh.execute(WS);
    // one reject with the rule; no accepted run
    expect(res.rejected).toBe(1);
    expect(res.rejects[0]!.reason).toBe(rule);
    expect(store.of('accepted')).toHaveLength(0);
    // AC-37: the rejected run is not downloaded again
    hub.calls = [];
    await refresh.execute(WS);
    expect(hub.count('download:')).toBe(0);
  });

  it('AC-37: a read failure of the reader (digest, layout) is a rejected run with its rule', async () => {
    await install();
    hub.runs['acme/api'] = [runOf(1)];
    withArtifact(hub, 1, { digest: 'sha256:abc' });
    reader.outcomes[100_001] = { ok: false, rule: RULES.digest };
    const res = await refresh.execute(WS);
    // rule text from the reader
    expect(res.rejects).toEqual([{ repo: 'acme/api', actions_run_id: 1, reason: RULES.digest }]);
  });

  it('AC-39: a too large download is rejected', async () => {
    await install();
    hub.runs['acme/api'] = [runOf(1)];
    withArtifact(hub, 1);
    hub.downloads[100_001] = { ok: false, problem: 'too_large' };
    const res = await refresh.execute(WS);
    // the zip rule
    expect(res.rejects[0]!.reason).toBe(RULES.zipTooLarge);
  });

  it('AC-50: the run links to the installation merged last before it started; before any merge it is rejected', async () => {
    const v1 = await install({ mergedAt: new Date('2026-12-20T00:00:00Z') });
    const v2 = await install({ mergedAt: new Date('2026-12-25T09:00:00Z'), agentVersion: 2 });
    // run 1 starts 10:00:01, after v2 merged; run 2 starts before any merge
    hub.runs['acme/api'] = [runOf(1), runOf(2, { startedAt: new Date('2026-12-19T00:00:00Z') })];
    withArtifact(hub, 1);
    withArtifact(hub, 2);
    const res = await refresh.execute(WS);
    const accepted = store.of('accepted')[0]!.record as { installation: { id: string } };
    // linked to the later export; the early run is rejected
    expect(accepted.installation.id).toBe(v2.id);
    expect(accepted.installation.id).not.toBe(v1.id);
    expect(res.rejects).toEqual([{ repo: 'acme/api', actions_run_id: 2, reason: 'no matching installation' }]);
  });

  it("AC-47: a merged export PR becomes merged with GitHub's time, a closed one becomes closed, a merged one is not read", async () => {
    const open = await install({ status: 'pr_open', prNumber: 11, mergedAt: null });
    const closing = await install({ status: 'pr_open', prNumber: 12, mergedAt: null, repo: 'acme/web', repoGithubId: 9 });
    const done = await install({ status: 'merged', prNumber: 13 });
    hub.prStates['acme/api#11'] = { state: 'closed', merged: true, mergedAt: new Date('2026-12-25T08:00:00Z') };
    hub.prStates['acme/web#12'] = { state: 'closed', merged: false, mergedAt: null };
    hub.runs['acme/api'] = [];
    hub.runs['acme/web'] = [];
    await refresh.execute(WS);
    // statuses follow the PR; only pr_open installations cause a PR read
    expect(await installs.getById(WS, open.id)).toMatchObject({ status: 'merged', mergedAt: new Date('2026-12-25T08:00:00Z') });
    expect((await installs.getById(WS, closing.id))?.status).toBe('closed');
    expect((await installs.getById(WS, done.id))?.status).toBe('merged');
    expect(hub.count('pr:')).toBe(2);
  });

  it("AC-27: when another agent's export merges, the earlier merged installation of the other agent becomes replaced", async () => {
    const older = await install({ agentId: OTHER_AGENT, agentSlug: 'other', mergedAt: new Date('2026-12-20T00:00:00Z') });
    const mine = await install({ status: 'pr_open', prNumber: 21, mergedAt: null });
    hub.prStates['acme/api#21'] = { state: 'closed', merged: true, mergedAt: new Date('2026-12-24T00:00:00Z') };
    hub.runs['acme/api'] = [];
    await refresh.execute(WS);
    // the other agent's row is replaced, mine is merged and the older merge time is kept for linking
    expect(await installs.getById(WS, older.id)).toMatchObject({ status: 'replaced', mergedAt: new Date('2026-12-20T00:00:00Z') });
    expect((await installs.getById(WS, mine.id))?.status).toBe('merged');
  });

  it("AC-27: the same agent's older merged installation stays merged", async () => {
    const older = await install({ mergedAt: new Date('2026-12-20T00:00:00Z') });
    await install({ status: 'pr_open', prNumber: 22, mergedAt: null, agentVersion: 2 });
    hub.prStates['acme/api#22'] = { state: 'closed', merged: true, mergedAt: new Date('2026-12-24T00:00:00Z') };
    hub.runs['acme/api'] = [];
    await refresh.execute(WS);
    // same agent: nothing replaced
    expect((await installs.getById(WS, older.id))?.status).toBe('merged');
  });

  it('AC-46: a run still in progress is not stored; it is stored by the first refresh after it completes', async () => {
    await install();
    hub.runs['acme/api'] = [runOf(1, { conclusion: null })];
    withArtifact(hub, 1);
    const first = await refresh.execute(WS);
    // nothing considered, nothing remembered
    expect(first.stored + first.skipped + first.rejected).toBe(0);
    expect(hub.count('artifacts:')).toBe(0);
    hub.runs['acme/api'] = [runOf(1, { conclusion: 'success' })];
    const second = await refresh.execute(WS);
    expect(second.stored).toBe(1);
  });

  it('AC-44: a re-run with a new attempt is stored as a new row, the old attempt is not stored again', async () => {
    await install();
    hub.runs['acme/api'] = [runOf(1)];
    withArtifact(hub, 1);
    await refresh.execute(WS);
    hub.runs['acme/api'] = [runOf(1), runOf(1, { attempt: 2 })];
    reader.outcomes[100_001] = { ok: true, artifact: artifactFor(1, { run_attempt: 2 }), digest: 'unavailable' };
    const res = await refresh.execute(WS);
    // only attempt 2 is new
    expect(res.stored).toBe(1);
    expect(store.of('accepted')).toHaveLength(2);
  });

  it('AC-40: a failure the runner reported becomes a failed row carrying its error and artifact', async () => {
    await install();
    hub.runs['acme/api'] = [runOf(1, { conclusion: 'failure' })];
    withArtifact(hub, 1);
    reader.outcomes[100_001] = {
      ok: true,
      artifact: artifactFor(1, { status: 'failed', error: 'Model call failed' }),
      digest: 'unavailable',
    };
    const res = await refresh.execute(WS);
    // failed row, counted as stored, error text kept
    expect(res.stored).toBe(1);
    expect(store.of('failed')[0]!.record).toMatchObject({ error: 'Model call failed', prNumber: 7 });
  });

  it('AC-88: the accepted record carries the run, not a URL of the artifact', async () => {
    await install();
    hub.runs['acme/api'] = [runOf(1)];
    withArtifact(hub, 1);
    await refresh.execute(WS);
    const rec = store.of('accepted')[0]!.record as { run: IngestRun };
    // the run metadata is what the store derives the link from
    expect(rec.run.htmlUrl).toBe('https://github.com/acme/api/actions/runs/1');
  });

  it('NFR-08: one log line per repository with counts and reasons, and no token or text of the result', async () => {
    await install();
    hub.runs['acme/api'] = [runOf(1), runOf(2, { event: 'push' })];
    withArtifact(hub, 1);
    reader.outcomes[100_001] = {
      ok: true,
      artifact: artifactFor(1, { error: 'ghp_SECRETSECRETSECRETSECRET1234', agent: 'Secret agent name' }),
      digest: 'unavailable',
    };
    await refresh.execute(WS);
    const lines = logger.lines.filter((l) => l.msg === 'ci refresh: repository checked');
    // one line with the numbers, the reason names and a duration
    expect(lines).toHaveLength(1);
    expect(lines[0]!.obj).toMatchObject({ repo: 'acme/api', listed: 2, stored: 1, skipped: 0, rejected: 1, rejects: [RULES.event], durationMs: 0 });
    expect(JSON.stringify(logger.lines)).not.toMatch(/ghp_|Secret agent/);
  });

  it('NFR-07: a repository error line has no token even when GitHub put one into the message', async () => {
    await install();
    hub.failListing['acme/api'] = new Error('bad credentials ghp_' + 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789');
    const res = await refresh.execute(WS);
    // masked in the answer and in the log
    expect(res.errors[0]!.message).not.toContain('ghp_ABCDEFGHIJ');
    expect(JSON.stringify(logger.lines)).not.toContain('ghp_ABCDEFGHIJ');
  });

  it('AC-35: every polled installation gets last_synced_at set to the refresh time', async () => {
    const i = await install({ status: 'pr_open', mergedAt: null });
    hub.runs['acme/api'] = [];
    await refresh.execute(WS);
    // the clock of the refresh
    expect((await installs.getById(WS, i.id))?.lastSyncedAt).toEqual(NOW);
  });
});
