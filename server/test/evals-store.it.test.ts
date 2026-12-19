/**
 * Eval stores against a real Postgres (testcontainers): cases, runs, the consistent run snapshot,
 * and the reviews read side that evals use (`decidedFinding`, `pullRef`, `diffForPull`).
 */
import { inspect } from 'node:util';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { eq, sql } from 'drizzle-orm';
import { startPg, dockerAvailable, type PgFixture } from './helpers/pg.js';
import * as t from '../src/db/schema.js';
import { seed } from '../src/db/seed.js';
import { createAgentsModule, type AgentsFacade } from '../src/modules/agents/index.js';
import { createReviewsModule, type ReviewsFacade } from '../src/modules/reviews/index.js';
import { formatSkillBlock } from '../src/modules/reviews/domain/skill-block.js';
import { DrizzleDecidedFindingReader } from '../src/modules/reviews/infrastructure/drizzle-decided-finding.reader.js';
import { DrizzleEvalCaseRepository } from '../src/modules/evals/infrastructure/drizzle-eval-case.repository.js';
import { DrizzleEvalRunRepository } from '../src/modules/evals/infrastructure/drizzle-eval-run.repository.js';
import { DrizzleRunSnapshotReader } from '../src/modules/evals/infrastructure/drizzle-run-snapshot.reader.js';
import { EvalStoreError } from '../src/modules/evals/infrastructure/eval-store.error.js';
import {
  RunningRunConflict,
  type CaseResultWrite,
  type NewEvalCase,
  type NewEvalRun,
  type RunCaseSnapshot,
  type RunFinish,
} from '../src/modules/evals/application/ports.js';
import { aggregate } from '../src/modules/evals/domain/metrics.js';
import { scoreCase } from '../src/modules/evals/domain/scoring.js';
import type { Expectation } from '../src/modules/evals/domain/types.js';
import type { CaseProvenance } from '../src/modules/evals/domain/case.js';

const d = (await dockerAvailable()) ? describe : describe.skip;

const NOW = new Date('2026-12-17T10:00:00.000Z');
const SENTINEL = 'SENTINEL-DIFF-TEXT-7f3a';
const PATCH = '@@ -1,2 +1,2 @@\n ctx\n-old\n+new';

const expectation = (file: string): Expectation => ({
  file,
  startLine: 1,
  endLine: 2,
  severity: null,
  category: null,
  title: null,
});

const newCase = (agentId: string, findingId: string | null, over: Partial<NewEvalCase> = {}): NewEvalCase => {
  const provenance: CaseProvenance | null = findingId
    ? { findingId, repo: 'acme/web', prNumber: 7, headSha: 'head1', decision: 'accepted', diffSource: 'clone' }
    : null;
  return {
    agentId,
    name: 'case',
    kind: 'must_find',
    state: 'confirmed',
    note: null,
    prNumber: 7,
    prTitle: 'PR title',
    prAuthor: 'ann',
    prBody: 'body',
    diff: 'diff --git a/src/a.ts b/src/a.ts\n--- a/src/a.ts\n+++ b/src/a.ts\n' + PATCH,
    expectations: [expectation('src/a.ts')],
    provenance,
    contentHash: 'hash-' + (findingId ?? 'manual'),
    createdAt: NOW,
    updatedAt: NOW,
    ...over,
  };
};

const newRun = (agentId: string, over: Partial<NewEvalRun> = {}): NewEvalRun => ({
  agentId,
  agentName: 'Agent',
  agentVersion: 3,
  scope: 'full',
  provider: 'openai',
  model: 'model-x',
  strategy: 'single-pass',
  systemPrompt: 'system prompt',
  skills: [{ id: 'sk1', name: 'S', version: 2, order: 0, text: 'skill text' }],
  fingerprint: 'fp',
  datasetVersion: 'ds',
  caseCount: 2,
  startedAt: NOW,
  ...over,
});

const snap = (caseId: string, position: number, over: Partial<RunCaseSnapshot> = {}): RunCaseSnapshot => ({
  caseId,
  position,
  name: `case ${position}`,
  kind: 'must_find',
  contentHash: `h${position}`,
  prNumber: 7,
  prTitle: 'PR title',
  prAuthor: 'ann',
  prBody: null,
  diff: 'frozen diff ' + position,
  expectations: [expectation('src/a.ts')],
  ...over,
});

const scoredWrite = (caseId: string, costUsd: number | null = 0.01): CaseResultWrite => {
  const kept = [
    {
      file: 'src/a.ts',
      startLine: 1,
      endLine: 2,
      severity: 'warning',
      category: 'bug',
      title: 'T',
      rationale: 'R',
      suggestion: null,
      confidence: 0.9,
    },
  ];
  const score = scoreCase('must_find', [expectation('src/a.ts')], { kept, dropped: [] });
  return {
    caseId,
    status: 'scored',
    errorReason: null,
    score,
    kept: kept.map((f, i) => ({ ...f, label: score.labels[i]!.label, expectationIndex: score.labels[i]!.expectationIndex })),
    dropped: [],
    durationMs: 120,
    tokensIn: 100,
    tokensOut: 20,
    costUsd,
  };
};

const finishOf = (over: Partial<RunFinish> = {}): RunFinish => {
  const m = aggregate([]);
  return {
    status: 'completed',
    failReason: null,
    metrics: m,
    tokensIn: 5,
    tokensOut: 6,
    costUsd: 0.5,
    costComplete: true,
    durationMs: 900,
    finishedAt: new Date('2026-12-17T10:00:05.000Z'),
    ...over,
  };
};

d('eval stores and the reviews read side', () => {
  let pg: PgFixture;
  let db: PgFixture['handle']['db'];
  let sqlc: PgFixture['handle']['sql'];
  let ws1: string;
  let ws2: string;
  let reviews: ReviewsFacade;
  const git: { diff: () => Promise<unknown> } = { diff: async () => ({ raw: '', files: [] }) };
  let cases: DrizzleEvalCaseRepository;
  let runs: DrizzleEvalRunRepository;
  let snapshots: DrizzleRunSnapshotReader;
  let promptSkillsFor: AgentsFacade['promptSkillsFor'];

  let seq = 0;
  const uniq = (p: string) => `${p}-${++seq}`;

  async function mkAgent(workspaceId = ws1, name = uniq('agent')) {
    const [a] = await db
      .insert(t.agents)
      .values({ workspaceId, name, provider: 'openai', model: 'm1', systemPrompt: 'sys ' + name, strategy: 'single-pass' })
      .returning();
    return a!;
  }

  async function mkSkill(over: { enabled?: boolean; body?: string; name?: string } = {}) {
    const [s] = await db
      .insert(t.skills)
      .values({
        workspaceId: ws1,
        name: over.name ?? uniq('skill'),
        description: 'desc\nline two',
        type: 'rubric',
        source: 'manual',
        body: over.body ?? 'skill body',
        enabled: over.enabled ?? true,
      })
      .returning();
    return s!;
  }

  async function mkPull(workspaceId = ws1, number = 7) {
    const name = uniq('web');
    const [repo] = await db
      .insert(t.repos)
      .values({ workspaceId, owner: 'acme', name, fullName: `acme/${name}` })
      .returning();
    const [pr] = await db
      .insert(t.pullRequests)
      .values({
        workspaceId,
        repoId: repo!.id,
        number,
        title: 'PR title',
        author: 'ann',
        branch: 'feat',
        base: 'main',
        headSha: 'head-new',
        lastReviewedSha: 'head-old',
        body: 'PR body',
      })
      .returning();
    return { repo: repo!, pr: pr! };
  }

  async function mkFinding(prId: string, workspaceId: string, agentId: string | null, decided: 'accepted' | 'dismissed' | null) {
    const [review] = await db.insert(t.reviews).values({ workspaceId, prId, agentId, kind: 'review' }).returning();
    const [f] = await db
      .insert(t.findings)
      .values({
        reviewId: review!.id,
        file: 'src/a.ts',
        startLine: 3,
        endLine: 5,
        severity: 'warning',
        category: 'bug',
        title: 'Finding title',
        rationale: 'why',
        confidence: 0.8,
        acceptedAt: decided === 'accepted' ? NOW : null,
        dismissedAt: decided === 'dismissed' ? NOW : null,
      })
      .returning();
    return f!;
  }

  /** A run of a fresh agent with `n` frozen cases, created through the repository. */
  async function mkRun(n = 2, workspaceId = ws1) {
    const agent = await mkAgent(workspaceId);
    const ids = Array.from({ length: n }, () => crypto.randomUUID());
    const runId = await runs.create(workspaceId, newRun(agent.id, { caseCount: n }), ids.map((id, i) => snap(id, i)));
    return { agent, runId, caseIds: ids };
  }

  const runRow = async (id: string) => (await db.select().from(t.evalRuns).where(eq(t.evalRuns.id, id)))[0]!;
  const resultRows = (runId: string) =>
    db.select().from(t.evalRunResults).where(eq(t.evalRunResults.runId, runId)).orderBy(t.evalRunResults.position);
  const dump = async (runId: string) => JSON.stringify([await runRow(runId), await resultRows(runId)]);

  async function waitForUngrantedRelationLock(table: string, count: number) {
    for (let i = 0; i < 200; i++) {
      const [row] = await sqlc`SELECT count(*)::int AS n FROM pg_locks
        WHERE NOT granted AND locktype = 'relation' AND relation = ${table}::regclass`;
      if ((row!.n as number) >= count) return;
      await new Promise((r) => setTimeout(r, 25));
    }
    throw new Error(`no ungranted lock on ${table}`);
  }

  beforeAll(async () => {
    pg = await startPg();
    db = pg.handle.db;
    sqlc = pg.handle.sql;
    ws1 = (await seed(db)).workspaceId;
    const [w2] = await db.insert(t.workspaces).values({ name: 'Other' }).returning();
    ws2 = w2!.id;
    reviews = createReviewsModule({
      runtime: { db, runBus: {} as never, git: git as never, llm: {} as never },
      agents: {} as never,
      repoIntel: {} as never,
      tokenizer: {} as never,
    }).facade;
    promptSkillsFor = createAgentsModule({ db, skills: { assertOwned: async () => {} } }).facade.promptSkillsFor;
    cases = new DrizzleEvalCaseRepository(db);
    runs = new DrizzleEvalRunRepository(db);
    snapshots = new DrizzleRunSnapshotReader(db, formatSkillBlock);
  }, 180_000);

  afterAll(async () => {
    await pg?.stop();
  });

  // ------------------------------------------------------------ reviews read side

  describe('reviews: DrizzleDecidedFindingReader and the facade', () => {
    it('AC-07: a decided finding is found with its decision, review agent, PR and repository', async () => {
      const agent = await mkAgent();
      const { pr, repo } = await mkPull();
      const accepted = await mkFinding(pr.id, ws1, agent.id, 'accepted');
      const dismissed = await mkFinding(pr.id, ws1, agent.id, 'dismissed');
      const undecided = await mkFinding(pr.id, ws1, agent.id, null);

      const reader = new DrizzleDecidedFindingReader(db);
      const a = await reader.find(ws1, accepted.id);
      expect(a).toEqual({
        finding: {
          id: accepted.id,
          file: 'src/a.ts',
          startLine: 3,
          endLine: 5,
          severity: 'warning',
          category: 'bug',
          title: 'Finding title',
          kind: 'finding',
          accepted: true,
          dismissed: false,
        },
        agentId: agent.id,
        pull: {
          id: pr.id,
          number: 7,
          title: 'PR title',
          author: 'ann',
          body: 'PR body',
          headSha: 'head-new',
          lastReviewedSha: 'head-old',
        },
        repoFullName: repo.fullName,
      });
      expect((await reader.find(ws1, dismissed.id))!.finding).toMatchObject({ accepted: false, dismissed: true });
      expect((await reader.find(ws1, undecided.id))!.finding).toMatchObject({ accepted: false, dismissed: false });
      // The facade is the same lookup.
      expect(await reviews.decidedFinding(ws1, accepted.id)).toEqual(a);
    });

    it('AC-07: a finding of another workspace, and a missing one, give null', async () => {
      const agent = await mkAgent();
      const { pr } = await mkPull();
      const f = await mkFinding(pr.id, ws1, agent.id, 'accepted');
      const reader = new DrizzleDecidedFindingReader(db);
      expect(await reader.find(ws2, f.id)).toBeNull();
      expect(await reviews.decidedFinding(ws2, f.id)).toBeNull();
      expect(await reader.find(ws1, crypto.randomUUID())).toBeNull();
      expect(await reviews.decidedFinding(ws1, crypto.randomUUID())).toBeNull();
    });

    it('AC-07: a finding whose review has no agent is found with agentId null', async () => {
      const { pr } = await mkPull();
      const f = await mkFinding(pr.id, ws1, null, 'dismissed');
      const found = await new DrizzleDecidedFindingReader(db).find(ws1, f.id);
      expect(found).not.toBeNull();
      expect(found!.agentId).toBeNull();
    });

    it('AC-07: pullRef gives repository and number, null outside the workspace or when missing', async () => {
      const { pr, repo } = await mkPull(ws1, 41);
      expect(await reviews.pullRef(ws1, pr.id)).toEqual({ repoFullName: repo.fullName, number: 41 });
      expect(await reviews.pullRef(ws2, pr.id)).toBeNull();
      expect(await reviews.pullRef(ws1, crypto.randomUUID())).toBeNull();
    });

    it('AC-90: diffForPull falls back to the stored patches when the clone diff throws or is empty', async () => {
      const { pr } = await mkPull();
      await db.insert(t.prFiles).values([
        { prId: pr.id, path: 'src/a.ts', patch: PATCH },
        { prId: pr.id, path: 'bin.png', patch: null },
      ]);
      git.diff = async () => {
        throw new Error('no clone');
      };
      const thrown = await reviews.diffForPull(ws1, pr.id);
      expect(thrown!.source).toBe('stored_patches');
      expect(thrown!.diff).toContain('diff --git a/src/a.ts b/src/a.ts');
      expect(thrown!.diff).toContain('+new');
      // The file without a patch is not part of the diff.
      expect(thrown!.diff).not.toContain('bin.png');

      git.diff = async () => ({ raw: '', files: [] });
      expect((await reviews.diffForPull(ws1, pr.id))!.source).toBe('stored_patches');
    });

    it('AC-90: diffForPull returns the clone diff when the clone has files; a PR without patches gives an empty stored diff', async () => {
      const { pr } = await mkPull();
      git.diff = async () => ({ raw: 'CLONE RAW DIFF', files: [{ path: 'src/a.ts', additions: 1, deletions: 1, hunks: [] }] });
      expect(await reviews.diffForPull(ws1, pr.id)).toEqual({ diff: 'CLONE RAW DIFF', source: 'clone' });

      git.diff = async () => ({ raw: '', files: [] });
      expect(await reviews.diffForPull(ws1, pr.id)).toEqual({ diff: '', source: 'stored_patches' });
    });

    it('AC-90: diffForPull gives null for another workspace or a missing PR', async () => {
      const { pr } = await mkPull();
      expect(await reviews.diffForPull(ws2, pr.id)).toBeNull();
      expect(await reviews.diffForPull(ws1, crypto.randomUUID())).toBeNull();
    });
  });

  // ------------------------------------------------------------ cases

  describe('DrizzleEvalCaseRepository', () => {
    it('AC-12: a second case for the same finding is refused with the existing case id, also when two saves overlap', async () => {
      const agent = await mkAgent();
      const sequentialFinding = crypto.randomUUID();
      const first = await cases.insert(ws1, newCase(agent.id, sequentialFinding));
      await expect(cases.insert(ws1, newCase(agent.id, sequentialFinding))).rejects.toMatchObject({
        code: 'eval_case_exists',
        details: { case_id: first.id },
      });

      const raceFinding = crypto.randomUUID();
      const settled = await Promise.allSettled([
        cases.insert(ws1, newCase(agent.id, raceFinding)),
        cases.insert(ws1, newCase(agent.id, raceFinding)),
      ]);
      const ok = settled.filter((s) => s.status === 'fulfilled');
      const refused = settled.filter((s) => s.status === 'rejected');
      expect(ok).toHaveLength(1);
      expect(refused).toHaveLength(1);
      const winner = (ok[0] as PromiseFulfilledResult<{ id: string }>).value.id;
      expect((refused[0] as PromiseRejectedResult).reason).toMatchObject({
        code: 'eval_case_exists',
        details: { case_id: winner },
      });
      const stored = await db.select().from(t.evalCases).where(eq(t.evalCases.sourceFindingId, raceFinding));
      expect(stored).toHaveLength(1);
    });

    it('AC-12: manual cases without a finding do not collide, and a deleted case frees its finding', async () => {
      const agent = await mkAgent();
      await cases.insert(ws1, newCase(agent.id, null));
      await cases.insert(ws1, newCase(agent.id, null));
      const finding = crypto.randomUUID();
      const c = await cases.insert(ws1, newCase(agent.id, finding));
      expect(await cases.delete(ws1, c.id)).toBe(true);
      expect(await cases.delete(ws1, c.id)).toBe(false);
      const again = await cases.insert(ws1, newCase(agent.id, finding));
      expect(again.id).not.toBe(c.id);
    });

    it('AC-14: the case keeps its frozen input and provenance when the PR, review and finding are deleted', async () => {
      const agent = await mkAgent();
      const { pr } = await mkPull();
      const finding = await mkFinding(pr.id, ws1, agent.id, 'accepted');
      const made = await cases.insert(ws1, newCase(agent.id, finding.id));
      await db.delete(t.pullRequests).where(eq(t.pullRequests.id, pr.id));
      expect(await db.select().from(t.findings).where(eq(t.findings.id, finding.id))).toHaveLength(0);

      const read = await cases.get(ws1, made.id);
      expect(read).toEqual(made);
      expect(read!.provenance!.findingId).toBe(finding.id);
      expect(read!.diff).toContain('+new');
      // And the run reads it.
      const snapshot = await snapshots.read(ws1, agent.id);
      expect(snapshot!.cases.map((c) => c.id)).toEqual([made.id]);
    });

    it('AC-22: deleting the agent deletes its cases and keeps its runs readable', async () => {
      const { agent, runId, caseIds } = await mkRun(1);
      const c = await cases.insert(ws1, newCase(agent.id, null));
      await db.delete(t.agents).where(eq(t.agents.id, agent.id));
      expect(await cases.get(ws1, c.id)).toBeNull();
      expect((await runRow(runId)).agentName).toBe('Agent');
      expect(await resultRows(runId)).toHaveLength(caseIds.length);
    });

    it('AC-21: deleting a case keeps the earlier run and its results unchanged', async () => {
      const agent = await mkAgent();
      const c = await cases.insert(ws1, newCase(agent.id, null));
      const runId = await runs.create(ws1, newRun(agent.id, { caseCount: 1 }), [snap(c.id, 0)]);
      await runs.saveResult(ws1, runId, scoredWrite(c.id));
      await runs.finish(ws1, runId, finishOf());
      const before = await dump(runId);
      expect(await cases.delete(ws1, c.id)).toBe(true);
      expect(await dump(runId)).toBe(before);
    });

    it('AC-12: listByPull finds cases by repository and number from their provenance, scoped by workspace', async () => {
      const agent = await mkAgent();
      const mine = await cases.insert(ws1, newCase(agent.id, crypto.randomUUID(), {
        provenance: { findingId: crypto.randomUUID(), repo: 'acme/listed', prNumber: 99, headSha: 'h', decision: 'accepted', diffSource: 'clone' },
      }));
      await cases.insert(ws1, newCase(agent.id, crypto.randomUUID(), {
        provenance: { findingId: crypto.randomUUID(), repo: 'acme/listed', prNumber: 100, headSha: 'h', decision: 'accepted', diffSource: 'clone' },
      }));
      const links = await cases.listByPull(ws1, 'acme/listed', 99);
      expect(links).toEqual([{ findingId: mine.provenance!.findingId, caseId: mine.id, agentId: agent.id }]);
      expect(await cases.listByPull(ws2, 'acme/listed', 99)).toEqual([]);
    });

    it('AC-12: get, update and setState are scoped by workspace and give null for a missing case', async () => {
      const agent = await mkAgent();
      const c = await cases.insert(ws1, newCase(agent.id, null, { state: 'draft', kind: 'must_not_flag' }));
      expect(await cases.get(ws2, c.id)).toBeNull();
      expect(await cases.setState(ws2, c.id, 'confirmed', NOW)).toBeNull();
      expect(await cases.edit(ws2, c.id, (cur) => ({ ...cur, name: 'x', note: null, expectations: [], contentHash: 'h', updatedAt: NOW }))).toBeNull();
      const later = new Date('2026-12-18T00:00:00.000Z');
      const confirmed = await cases.setState(ws1, c.id, 'confirmed', later);
      expect(confirmed).toMatchObject({ state: 'confirmed', updatedAt: later });
      const edited = await cases.edit(ws1, c.id, (cur) => ({ ...cur, name: 'renamed', note: 'n', expectations: [expectation('src/b.ts')], contentHash: 'h2', updatedAt: later }));
      expect(edited).toMatchObject({ name: 'renamed', note: 'n', contentHash: 'h2', expectations: [expectation('src/b.ts')] });
      expect(await cases.setState(ws1, crypto.randomUUID(), 'confirmed', later)).toBeNull();
    });
  });

  describe('DrizzleEvalCaseRepository.edit', () => {
    it('AC-18: two edits queued behind the row lock are applied one after the other, each from what the other left', async () => {
      const agent = await mkAgent();
      const c = await cases.insert(ws1, newCase(agent.id, null, { state: 'draft', kind: 'must_not_flag' }));
      let a!: ReturnType<typeof cases.edit>;
      let b!: ReturnType<typeof cases.edit>;
      await sqlc.begin(async (tx) => {
        await tx`SELECT id FROM eval_cases WHERE id = ${c.id} FOR UPDATE`;
        a = cases.edit(ws1, c.id, (cur) => ({ ...cur, name: 'from A', updatedAt: NOW }));
        b = cases.edit(ws1, c.id, (cur) => ({ ...cur, note: 'from B', updatedAt: NOW }));
        for (let i = 0; i < 200; i++) {
          const [row] = await sqlc`SELECT count(*)::int AS n FROM pg_stat_activity WHERE wait_event_type = 'Lock' AND state = 'active'`;
          if ((row!.n as number) >= 2) break;
          await new Promise((r) => setTimeout(r, 25));
        }
      });
      await Promise.all([a, b]);
      // Expected: both changes are in the row, whichever went first.
      expect(await cases.get(ws1, c.id)).toMatchObject({ name: 'from A', note: 'from B' });
    });

    it('AC-18: what the plan throws reaches the caller unchanged and the row stays as it was', async () => {
      const agent = await mkAgent();
      const c = await cases.insert(ws1, newCase(agent.id, null, { state: 'draft', kind: 'must_not_flag' }));
      const rule = new Error('a rule of the case');
      await expect(
        cases.edit(ws1, c.id, () => {
          throw rule;
        }),
      ).rejects.toBe(rule);
      expect(await cases.get(ws1, c.id)).toEqual(c);
    });
  });

  // ------------------------------------------------------------ snapshot reader

  describe('DrizzleRunSnapshotReader', () => {
    it('AC-26: skills are the enabled linked ones in prompt order, rendered like a review renders them', async () => {
      const agent = await mkAgent();
      const b = await mkSkill({ name: 'B skill', body: 'body b' });
      const a = await mkSkill({ name: 'A skill', body: 'body a' });
      const off = await mkSkill({ name: 'Off skill', enabled: false });
      await mkSkill({ name: 'Unlinked skill' });
      await db.insert(t.agentSkills).values([
        { agentId: agent.id, skillId: b.id, order: 0 },
        { agentId: agent.id, skillId: a.id, order: 1 },
        { agentId: agent.id, skillId: off.id, order: 2 },
      ]);
      const expected = await promptSkillsFor(ws1, agent.id);
      expect(expected.map((s) => s.id)).toEqual([b.id, a.id]);

      const read = await snapshots.read(ws1, agent.id);
      expect(read).not.toBeNull();
      expect(read!.skills.map((s) => s.id)).toEqual(expected.map((s) => s.id));
      expect(read!.skills.map((s) => s.text)).toEqual(
        expected.map((s) => formatSkillBlock(s)),
      );
      expect(read!.skills.map((s) => s.order)).toEqual([0, 1]);
      expect(read!.skills[0]).toMatchObject({ name: 'B skill', version: 1 });
      expect(read!.agent).toMatchObject({ id: agent.id, name: agent.name, version: 1, provider: 'openai', model: 'm1', strategy: 'single-pass' });
    });

    it('AC-26: only confirmed cases, or the named case in any state; another workspace and unknown ids give null', async () => {
      const agent = await mkAgent();
      const confirmed = await cases.insert(ws1, newCase(agent.id, null));
      const draft = await cases.insert(ws1, newCase(agent.id, null, { state: 'draft', kind: 'must_not_flag' }));
      const other = await mkAgent();
      const foreign = await cases.insert(ws1, newCase(other.id, null));

      expect((await snapshots.read(ws1, agent.id))!.cases.map((c) => c.id)).toEqual([confirmed.id]);
      expect((await snapshots.read(ws1, agent.id, draft.id))!.cases.map((c) => c.id)).toEqual([draft.id]);
      expect(await snapshots.read(ws1, agent.id, foreign.id)).toBeNull();
      expect(await snapshots.read(ws1, agent.id, crypto.randomUUID())).toBeNull();
      expect(await snapshots.read(ws2, agent.id)).toBeNull();
      expect(await snapshots.read(ws1, crypto.randomUUID())).toBeNull();
    });

    it('AC-26: agent, skills and cases come from one moment, also when a skill and a case change while the read waits', async () => {
      const agent = await mkAgent();
      const skill = await mkSkill({ body: 'OLD BODY' });
      await db.insert(t.agentSkills).values({ agentId: agent.id, skillId: skill.id, order: 0 });
      const c = await cases.insert(ws1, newCase(agent.id, null, { name: 'OLD NAME' }));

      let readPromise!: ReturnType<typeof snapshots.read>;
      await sqlc.begin(async (tx) => {
        await tx`LOCK TABLE eval_cases IN ACCESS EXCLUSIVE MODE`;
        readPromise = snapshots.read(ws1, agent.id);
        // The reader has read the agent and the skills and now waits for the cases.
        await waitForUngrantedRelationLock('eval_cases', 1);
        await tx`UPDATE skills SET body = 'NEW BODY' WHERE id = ${skill.id}`;
        await tx`UPDATE eval_cases SET name = 'NEW NAME' WHERE id = ${c.id}`;
      });
      const read = await readPromise;
      expect(read!.skills[0]!.text).toContain('OLD BODY');
      expect(read!.cases[0]!.name).toBe('OLD NAME');

      // A read that starts afterwards sees the change.
      const later = await snapshots.read(ws1, agent.id);
      expect(later!.skills[0]!.text).toContain('NEW BODY');
      expect(later!.cases[0]!.name).toBe('NEW NAME');
    });
  });

  // ------------------------------------------------------------ runs

  describe('DrizzleEvalRunRepository', () => {
    it('AC-28: create stores the run with its configuration and one pending result per case, copied from the snapshot', async () => {
      const agent = await mkAgent();
      const ids = [crypto.randomUUID(), crypto.randomUUID()];
      const runId = await runs.create(ws1, newRun(agent.id), [snap(ids[0]!, 0), snap(ids[1]!, 1, { kind: 'must_not_flag', prNumber: null, prAuthor: null, prBody: 'b' })]);

      const run = await runRow(runId);
      expect(run).toMatchObject({
        workspaceId: ws1,
        agentId: agent.id,
        agentName: 'Agent',
        agentVersion: 3,
        scope: 'full',
        status: 'running',
        failReason: null,
        provider: 'openai',
        model: 'model-x',
        strategy: 'single-pass',
        systemPrompt: 'system prompt',
        skills: [{ id: 'sk1', name: 'S', version: 2, order: 0, text: 'skill text' }],
        fingerprint: 'fp',
        datasetVersion: 'ds',
        caseCount: 2,
        recall: null,
        finishedAt: null,
        durationMs: null,
      });
      expect(run.startedAt).toEqual(NOW);
      const results = await resultRows(runId);
      expect(results.map((r) => [r.caseId, r.position, r.status, r.caseName, r.caseKind, r.diff])).toEqual([
        [ids[0], 0, 'pending', 'case 0', 'must_find', 'frozen diff 0'],
        [ids[1], 1, 'pending', 'case 1', 'must_not_flag', 'frozen diff 1'],
      ]);
      expect(results[1]).toMatchObject({ prNumber: null, prAuthor: null, prBody: 'b', contentHash: 'h1' });
      expect(results[0]!.expectations).toEqual([expectation('src/a.ts')]);
      expect(await runs.findRunning(ws1, agent.id)).toEqual({ id: runId });
      expect(await runs.findRunning(ws2, agent.id)).toBeNull();
    });

    it('AC-31: a second run of the same agent is a RunningRunConflict from the constraint and leaves no rows, also when two starts overlap', async () => {
      const agent = await mkAgent();
      const first = await runs.create(ws1, newRun(agent.id), [snap(crypto.randomUUID(), 0)]);
      const before = await db.select().from(t.evalRuns).where(eq(t.evalRuns.agentId, agent.id));
      await expect(runs.create(ws1, newRun(agent.id, { scope: 'single' }), [snap(crypto.randomUUID(), 0)])).rejects.toBeInstanceOf(
        RunningRunConflict,
      );
      expect(await db.select().from(t.evalRuns).where(eq(t.evalRuns.agentId, agent.id))).toEqual(before);

      await runs.finish(ws1, first, finishOf());
      const other = await mkAgent();
      const settled = await Promise.allSettled([
        runs.create(ws1, newRun(other.id), [snap(crypto.randomUUID(), 0)]),
        runs.create(ws1, newRun(other.id), [snap(crypto.randomUUID(), 0)]),
      ]);
      expect(settled.filter((s) => s.status === 'fulfilled')).toHaveLength(1);
      const rejected = settled.filter((s) => s.status === 'rejected') as PromiseRejectedResult[];
      expect(rejected).toHaveLength(1);
      expect(rejected[0]!.reason).toBeInstanceOf(RunningRunConflict);

      // After the run ended, the agent may run again.
      const again = await runs.create(ws1, newRun(agent.id), [snap(crypto.randomUUID(), 0)]);
      expect(again).not.toBe(first);
    });

    it('AC-31: runs of different agents run side by side', async () => {
      const a = await mkRun(1);
      const b = await mkRun(1);
      expect(a.runId).not.toBe(b.runId);
    });

    it('AC-28: saveResult stores the end of a case and finish stores status, metrics, tokens, cost and duration', async () => {
      const { runId, caseIds } = await mkRun(2);
      expect(await runs.saveResult(ws1, runId, scoredWrite(caseIds[0]!))).toBe('applied');
      const errWrite: CaseResultWrite = {
        caseId: caseIds[1]!, status: 'error', errorReason: 'timeout', score: null, kept: [], dropped: [],
        durationMs: 50, tokensIn: 0, tokensOut: 0, costUsd: null,
      };
      expect(await runs.saveResult(ws1, runId, errWrite)).toBe('applied');
      const [r0, r1] = await resultRows(runId);
      expect(r0).toMatchObject({ status: 'scored', passed: true, expected: 1, got: 1, matched: 1, violated: 0, tokensIn: 100, tokensOut: 20, costUsd: 0.01, durationMs: 120, errorReason: null });
      expect(r0!.outcomes).toEqual(['matched']);
      expect((r0!.kept as { label: string; title: string }[])[0]).toMatchObject({ label: 'matched', title: 'T' });
      expect(r1).toMatchObject({ status: 'error', errorReason: 'timeout', passed: null, expected: null, got: null, costUsd: null });

      const metrics = aggregate([
        { kind: 'must_find', status: 'scored', score: scoredWrite(caseIds[0]!).score, tokensIn: 100, tokensOut: 20, costUsd: 0.01 },
        { kind: 'must_find', status: 'error', score: null, tokensIn: 0, tokensOut: 0, costUsd: null },
      ]);
      expect(await runs.finish(ws1, runId, finishOf({ status: 'completed_with_errors', metrics, tokensIn: 100, tokensOut: 20, costUsd: 0.01, costComplete: false, durationMs: 777 }))).toBe('applied');
      const run = await runRow(runId);
      expect(run).toMatchObject({ status: 'completed_with_errors', failReason: null, recall: 1, precision: 1, tp: 1, mustFindTotal: 1, scored: 1, errors: 1, passed: 1, tokensIn: 100, tokensOut: 20, costUsd: 0.01, costComplete: false, durationMs: 777 });
      expect(run.finishedAt).toEqual(new Date('2026-12-17T10:00:05.000Z'));
      expect(await runs.findRunning(ws1, run.agentId)).toBeNull();
    });

    it('AC-28: for a must_not_flag case "expected N, got M" is 0 and the number of violated expectations', async () => {
      const agent = await mkAgent();
      const id = crypto.randomUUID();
      const runId = await runs.create(ws1, newRun(agent.id, { caseCount: 1 }), [snap(id, 0, { kind: 'must_not_flag' })]);
      const w = scoredWrite(id);
      const kept = w.kept.map(({ label: _l, expectationIndex: _e, ...f }) => f);
      const score = scoreCase('must_not_flag', [expectation('src/a.ts')], { kept, dropped: [] });
      await runs.saveResult(ws1, runId, { ...w, score });
      expect((await resultRows(runId))[0]).toMatchObject({ passed: false, expected: 0, got: 1, violated: 1, matched: 0 });
    });

    it('AC-50: finish turns results that are still pending into error / internal in the same write', async () => {
      const { runId, caseIds } = await mkRun(2);
      await runs.saveResult(ws1, runId, scoredWrite(caseIds[0]!));
      expect(await runs.finish(ws1, runId, finishOf({ status: 'failed', failReason: 'store_failed' }))).toBe('applied');
      const rows = await resultRows(runId);
      expect(rows.map((r) => [r.status, r.errorReason])).toEqual([['scored', null], ['error', 'internal']]);
      expect((await runRow(runId)).status).toBe('failed');
    });

    it('AC-50: a workspace mismatch is run_closed and changes nothing', async () => {
      const { runId, caseIds } = await mkRun(1);
      const before = await dump(runId);
      expect(await runs.saveResult(ws2, runId, scoredWrite(caseIds[0]!))).toBe('run_closed');
      expect(await runs.finish(ws2, runId, finishOf())).toBe('run_closed');
      expect(await dump(runId)).toBe(before);
    });

    it('AC-50: closing keeps scored results, ends the rest as interrupted, and a later saveResult and finish return run_closed and change no row', async () => {
      const { agent, runId, caseIds } = await mkRun(3);
      await runs.saveResult(ws1, runId, scoredWrite(caseIds[0]!, 0.02));
      // A run of another workspace is closed as well.
      const foreign = await mkRun(1, ws2);

      const { closed, failedRunIds } = await runs.closeInterrupted(new Date('2026-12-17T10:01:00.000Z'));
      expect(failedRunIds).toEqual([]);
      const mine = closed.find((c) => c.runId === runId)!;
      expect(closed.map((c) => c.runId)).toContain(foreign.runId);
      expect(mine).toMatchObject({
        workspaceId: ws1,
        agentId: agent.id,
        scope: 'full',
        caseCount: 3,
        scored: 1,
        errors: 2,
        tokensIn: 100,
        tokensOut: 20,
        durationMs: 60_000,
      });
      expect(await db.select().from(t.evalRuns).where(eq(t.evalRuns.status, 'running'))).toEqual([]);

      const run = await runRow(runId);
      // Metrics of a failed run: ratios null, score counters 0, coverage counts real.
      expect(run).toMatchObject({ status: 'failed', failReason: 'interrupted', recall: null, precision: null, grounding: null, tp: 0, passed: 0, scored: 1, errors: 2, tokensIn: 100, tokensOut: 20, durationMs: 60_000 });
      expect(run.finishedAt).toEqual(new Date('2026-12-17T10:01:00.000Z'));
      const rows = await resultRows(runId);
      expect(rows.map((r) => [r.status, r.errorReason])).toEqual([['scored', null], ['error', 'interrupted'], ['error', 'interrupted']]);
      expect(rows[0]).toMatchObject({ passed: true, got: 1, costUsd: 0.02 });

      const before = await dump(runId);
      expect(await runs.saveResult(ws1, runId, scoredWrite(caseIds[1]!))).toBe('run_closed');
      expect(await runs.finish(ws1, runId, finishOf())).toBe('run_closed');
      expect(await dump(runId)).toBe(before);
      // Recovery is idempotent and the agent may run again.
      expect(await runs.closeInterrupted(NOW)).toEqual({ closed: [], failedRunIds: [] });
      expect(await runs.findRunning(ws1, agent.id)).toBeNull();
      await runs.create(ws1, newRun(agent.id), [snap(crypto.randomUUID(), 0)]);
    });

    it('F6: with startedBefore only runs that started earlier are closed, a run of the recovering process stays running', async () => {
      await runs.closeInterrupted(NOW);
      const agentOld = await mkAgent(ws1);
      const agentNew = await mkAgent(ws1);
      const old = await runs.create(ws1, newRun(agentOld.id, { startedAt: new Date('2026-12-17T09:00:00.000Z') }), [snap(crypto.randomUUID(), 0)]);
      const fresh = await runs.create(ws1, newRun(agentNew.id, { startedAt: new Date('2026-12-17T11:00:00.000Z') }), [snap(crypto.randomUUID(), 0)]);

      const { closed } = await runs.closeInterrupted(new Date('2026-12-17T12:00:00.000Z'), NOW);

      // Expected: NOW is 10:00, so the run of 09:00 is closed and the one of 11:00 is not.
      expect(closed.map((c) => c.runId)).toEqual([old]);
      expect((await runRow(old)).status).toBe('failed');
      expect((await runRow(fresh)).status).toBe('running');
    });

    it('AC-50: a run whose own recovery transaction fails stays running and is reported, the other runs are still closed', async () => {
      // Earlier tests may leave runs behind: close them first so the result holds only these two.
      await runs.closeInterrupted(NOW);
      const bad = await mkRun(1);
      const good = await mkRun(1);
      await sqlc.unsafe(`CREATE FUNCTION eval_recovery_reject() RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN IF NEW.id = '${bad.runId}' THEN RAISE EXCEPTION 'recovery rejected'; END IF; RETURN NEW; END $$`);
      await sqlc.unsafe(`CREATE TRIGGER eval_recovery_reject BEFORE UPDATE ON eval_runs FOR EACH ROW EXECUTE FUNCTION eval_recovery_reject()`);
      let result;
      try {
        result = await runs.closeInterrupted(new Date('2026-12-17T10:02:00.000Z'));
      } finally {
        await sqlc.unsafe(`DROP TRIGGER eval_recovery_reject ON eval_runs`);
        await sqlc.unsafe(`DROP FUNCTION eval_recovery_reject()`);
      }
      expect(result.failedRunIds).toEqual([bad.runId]);
      expect(result.closed.map((c) => c.runId)).toEqual([good.runId]);
      expect((await runRow(good.runId)).status).toBe('failed');
      // The failed run is untouched, including its pending result (its transaction rolled back).
      expect(await runRow(bad.runId)).toMatchObject({ status: 'running', failReason: null, finishedAt: null });
      expect((await resultRows(bad.runId))[0]!.status).toBe('pending');
      expect(await runs.findRunning(ws1, bad.agent.id)).toEqual({ id: bad.runId });

      // The next start closes it.
      const retry = await runs.closeInterrupted(NOW);
      expect(retry.failedRunIds).toEqual([]);
      expect(retry.closed.map((c) => c.runId)).toEqual([bad.runId]);
    });

    it('AC-50: a result that races with the closing write waits for the lock and then reports run_closed', async () => {
      const { runId, caseIds } = await mkRun(1);
      let late!: ReturnType<typeof runs.saveResult>;
      await sqlc.begin(async (tx) => {
        await tx`SELECT id FROM eval_runs WHERE id = ${runId} FOR UPDATE`;
        late = runs.saveResult(ws1, runId, scoredWrite(caseIds[0]!));
        // Wait until the writer is queued behind the row lock.
        for (let i = 0; i < 200; i++) {
          const [row] = await sqlc`SELECT count(*)::int AS n FROM pg_stat_activity WHERE wait_event_type = 'Lock' AND state = 'active'`;
          if ((row!.n as number) >= 1) break;
          await new Promise((r) => setTimeout(r, 25));
        }
        await tx`UPDATE eval_runs SET status = 'failed', fail_reason = 'interrupted', finished_at = now() WHERE id = ${runId}`;
      });
      expect(await late).toBe('run_closed');
      expect((await resultRows(runId))[0]!.status).toBe('pending');
    });

    it('NFR-08: a failed write throws an EvalStoreError with identifiers only, no diff, no cause and no parameters', async () => {
      const agent = await mkAgent();
      await sqlc.unsafe(`ALTER TABLE eval_run_results ADD CONSTRAINT eval_results_reject_sentinel CHECK (diff NOT LIKE '%SENTINEL%')`);
      let createError: unknown;
      try {
        await runs.create(ws1, newRun(agent.id, { caseCount: 1 }), [snap(crypto.randomUUID(), 0, { diff: SENTINEL })]);
      } catch (e) {
        createError = e;
      } finally {
        await sqlc.unsafe(`ALTER TABLE eval_run_results DROP CONSTRAINT eval_results_reject_sentinel`);
      }
      expect(createError).toBeInstanceOf(EvalStoreError);
      expect(inspect(createError, { depth: 10 })).not.toContain(SENTINEL);
      expect((createError as Error).message).toContain('23514');
      expect((createError as Error).cause).toBeUndefined();

      const { runId, caseIds } = await mkRun(1);
      await sqlc.unsafe(`ALTER TABLE eval_run_results ADD CONSTRAINT eval_results_reject_kept CHECK (kept::text NOT LIKE '%SENTINEL%')`);
      let saveError: unknown;
      try {
        const w = scoredWrite(caseIds[0]!);
        await runs.saveResult(ws1, runId, { ...w, kept: w.kept.map((k) => ({ ...k, title: SENTINEL })) });
      } catch (e) {
        saveError = e;
      } finally {
        await sqlc.unsafe(`ALTER TABLE eval_run_results DROP CONSTRAINT eval_results_reject_kept`);
      }
      expect(saveError).toBeInstanceOf(EvalStoreError);
      expect(inspect(saveError, { depth: 10 })).not.toContain(SENTINEL);
      // The failed write left the result pending: the transaction rolled back.
      expect((await resultRows(runId))[0]!.status).toBe('pending');
    });
  });
});
