// Run: node --test .claude/skills/run-plan/scripts/sdd.test.mjs
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, describe, test } from 'node:test';
import {
  checksFor, commitGroups, coverage, fixDecision, fixesProblems, kebab, packagesOf, parseFixes, planSteps, slugOf,
  specIds,
} from './lib.mjs';

const SPEC = `# Spec: PR brief
Spec ID: SPEC-01
Status: approved
Date: 2026-12-07

## Acceptance criteria (EARS)
- **AC-01**: WHEN the user opens a PR, the system shall show the brief.
  Verify: e2e — brief visible
- AC-02: IF the model call fails, THEN the system shall show the deterministic skeleton.
### AC-03 — removed — merged into AC-02
- AC-04. WHERE caching is on, the system shall reuse the brief.

## Non-functional requirements
| NFR-01 | The system shall send at most 8 000 input tokens per brief. | Verify: unit |

## Traceability
| US-1 | AC-01, AC-07 | e2e |
`;

const PLAN = `## Development Plan: PR brief
Status: ready
Spec: specs/2026-12-07-pr-brief/spec.md (SPEC-01)
### Steps
1. Add the brief route
   covers: AC-01, NFR-01
   files: server/src/modules/brief/http/routes.ts (new)
2. Skeleton fallback
   covers: AC-02
3. Cache
   covers: AC-04
### Traceability
| AC-ID | Steps | Test or check |
|---|---|---|
| AC-01 | 1 | brief.it.test.ts |
| AC-02 | 2 | brief.test.ts |
| AC-04 | 3 | cache.test.ts |
| NFR-01 | 1 | budget.test.ts |
### Execution mode (ask the user before implementation)
Recommended: single agent
### Commit plan
| group | steps | package | commit message (with AC-IDs) | may run beside |
|---|---|---|---|---|
| G1 | 1, 2 | server | feat(pr-brief): route (AC-01, AC-02) | none |
| G2 | 3 | client | feat(pr-brief): cache (AC-04) | G1 |
`;

describe('spec and plan parsing', () => {
  test('specIds keeps defined criteria, drops removed ones and mere mentions', () => {
    assert.deepEqual(specIds(SPEC), { ids: ['AC-01', 'AC-02', 'AC-04', 'NFR-01'], removed: ['AC-03'] });
  });
  test('planSteps reads covers per step', () => {
    assert.deepEqual(planSteps(PLAN).map((s) => [s.n, s.covers]), [[1, ['AC-01', 'NFR-01']], [2, ['AC-02']], [3, ['AC-04']]]);
  });
  test('commitGroups reads the commit plan', () => {
    assert.deepEqual(commitGroups(PLAN).map((g) => [g.group, g.steps, g.package, g.beside]), [
      ['G1', [1, 2], 'server', []], ['G2', [3], 'client', ['G1']],
    ]);
  });
  test('slugOf and kebab', () => {
    assert.equal(slugOf('specs/2026-12-07-pr-brief/plan.md'), '2026-12-07-pr-brief');
    assert.equal(slugOf('/abs/repo/specs/2026-12-07-pr-brief'), '2026-12-07-pr-brief');
    assert.equal(slugOf('server/specs/blast-radius.md'), null);
    assert.equal(kebab('PR Why + Risk Brief!'), 'pr-why-risk-brief');
  });
});

describe('coverage (V0)', () => {
  test('a complete plan passes', () => assert.deepEqual(coverage(SPEC, PLAN).problems, []));
  test('an uncovered criterion, an unknown id and a step outside groups are reported', () => {
    const plan = PLAN.replace('   covers: AC-04', '   covers: AC-09').replace('| AC-04 | 3 | cache.test.ts |\n', '')
      .replace('| G2 | 3 |', '| G2 | 4 |');
    const { ok, problems } = coverage(SPEC, plan);
    assert.equal(ok, false);
    assert.deepEqual(problems, [
      'AC-04 is covered by no step',
      "AC-04 is missing from the plan's Traceability table",
      'step 3 covers AC-09, which the spec does not define',
      'step 3 is in no commit group',
    ]);
  });
  test('a draft spec, an open marker and a removed criterion in a step are reported', () => {
    const spec = SPEC.replace('Status: approved', 'Status: draft').concat('\n[NEEDS CLARIFICATION: which model?]\n');
    const plan = PLAN.replace('covers: AC-02', 'covers: AC-02, AC-03');
    const { problems } = coverage(spec, plan);
    assert.ok(problems.includes('spec Status is "draft", not approved'));
    assert.ok(problems.includes('spec has 1 open [NEEDS CLARIFICATION] marker(s)'));
    assert.ok(problems.includes('step 2 covers removed AC-03'));
  });
  test('a plan without a commit plan is reported', () => {
    assert.ok(coverage(SPEC, PLAN.split('### Commit plan')[0]).problems.includes('plan has no "### Commit plan" table'));
  });
});

describe('packages and checks', () => {
  test('packagesOf adds server for reviewer-core and ignores clones', () => {
    assert.deepEqual(packagesOf(['reviewer-core/src/a.ts', 'server/clones/x/a.ts', 'specs/x/spec.md']), ['server', 'reviewer-core']);
  });
  test('every server vitest run uses an unreachable database', () => {
    for (const c of checksFor('server', 'evidence', { it: true })) {
      assert.equal(c.env.DATABASE_URL, 'postgres://devdigest:devdigest@127.0.0.1:1/devdigest');
    }
  });
  test('baseline is unit and typecheck only; evidence adds the architecture checks', () => {
    assert.deepEqual(checksFor('server', 'baseline').map((c) => c.name), ['server:typecheck', 'server:unit']);
    assert.deepEqual(checksFor('server', 'evidence', { base: 'abc' }).map((c) => c.name),
      ['server:typecheck', 'server:unit', 'server:arch-check', 'server:check-layers', 'server:shared-diff']);
    assert.ok(checksFor('server', 'evidence', { it: true }).some((c) => c.name === 'server:integration' && c.docker));
    assert.ok(checksFor('client', 'evidence').some((c) => c.name === 'client:architecture-tests'));
  });
});

const fixes = (rows) => `| id | source | status | where | summary |\n|---|---|---|---|---|\n${rows.map((r) => `| ${r.join(' | ')} |`).join('\n')}\n`;

const row = (id, status) => [id, 'architecture-reviewer', status, 'server/src/a.ts:1', 'x'];

describe('fix loop', () => {
  test('parse and validate', () => {
    const rows = parseFixes(fixes([row('ARCH-1', 'fix'), row('ARCH-1', 'maybe'), row('X-1', 'fix')]));
    assert.deepEqual(fixesProblems(rows), ['duplicate id ARCH-1', 'ARCH-1: unknown status "maybe"', 'bad id "X-1"']);
  });
  test('open rows go to triage first, disputed ones to the user', () => {
    assert.equal(fixDecision(parseFixes(fixes([row('ARCH-1', 'open')])), []).action, 'triage');
    assert.equal(fixDecision(parseFixes(fixes([row('ARCH-1', 'disputed'), row('SEC-1', 'fix')])), []).action, 'ask');
  });
  test('a first round starts; nothing to fix is done', () => {
    assert.deepEqual(fixDecision(parseFixes(fixes([row('ARCH-1', 'fix'), row('GAP-AC-02', 'pre-existing')])), []).action, 'fix');
    assert.equal(fixDecision(parseFixes(fixes([row('ARCH-1', 'closed'), row('ARCH-2', 'pre-existing')])), [{ round: 1, open: ['ARCH-1'], closed: ['ARCH-1'] }]).action, 'done');
  });
  test('progress continues; no progress, a reopened row or the limit stop', () => {
    const history = [{ round: 1, open: ['ARCH-1', 'ARCH-2'], closed: ['ARCH-1'] }];
    assert.equal(fixDecision(parseFixes(fixes([row('ARCH-2', 'fix')])), history).action, 'fix');
    assert.match(fixDecision(parseFixes(fixes([row('ARCH-2', 'fix'), row('ARCH-3', 'fix')])), history).reason, /^no progress/);
    assert.match(fixDecision(parseFixes(fixes([row('ARCH-1', 'fix')])), history).reason, /^reopened/);
    const three = [1, 2, 3].map((round) => ({ round, open: ['A', 'B', 'C', 'D'].slice(0, 5 - round), closed: [] }));
    assert.match(fixDecision(parseFixes(fixes([row('ARCH-2', 'fix')])), three).reason, /limit is 3/);
  });
});

describe('CLI', () => {
  const repo = mkdtempSync(join(tmpdir(), 'sdd-cli-'));
  after(() => rmSync(repo, { recursive: true, force: true }));
  const cli = join(import.meta.dirname, 'sdd.mjs');
  const run = (...args) => {
    const r = spawnSync(process.execPath, [cli, ...args], { cwd: repo, encoding: 'utf8' });
    return { code: r.status, json: JSON.parse(r.stdout || '{}'), stderr: r.stderr };
  };
  const git = (...args) => spawnSync('git', args, { cwd: repo, encoding: 'utf8' });
  git('init', '-q', '-b', 'feat/x');
  git('config', 'user.email', 't@t');
  git('config', 'user.name', 't');
  const put = (path, text) => {
    mkdirSync(dirname(join(repo, path)), { recursive: true });
    writeFileSync(join(repo, path), text);
  };
  put('.gitignore', '.claude/agent-runs/\n');
  put('specs/2026-12-07-pr-brief/spec.md', SPEC);
  put('specs/2026-12-07-pr-brief/plan.md', PLAN);
  git('add', '.');
  git('commit', '-qm', 'init');

  test('init, stage, state and commit keep a run state', () => {
    assert.equal(run('init', 'bad slug').code, 2);
    const init = run('init', '2026-12-07-pr-brief', '--design', 'a.png', '--design', 'b.md', '--mode', 'single');
    assert.equal(init.code, 0, init.stderr);
    assert.deepEqual(init.json.inputs.design, ['a.png', 'b.md']);
    assert.equal(init.json.limits.maxFixRounds, 3);
    assert.equal(init.json.limits.withTests, false, 'test-writer is opt-in');
    assert.equal(init.json.limits.verifyEarly, false, 'the early verifier pass is opt-in');
    assert.equal(run('stage', '2026-12-07-pr-brief', 'spec').json.stage, 'spec');
    assert.equal(run('state', '2026-12-07-pr-brief', 'specId="SPEC-01"', 'round=2').json.round, 2);
    const c = run('commit', '2026-12-07-pr-brief', 'plan', 'HEAD');
    assert.equal(c.json.commits[0].subject, 'init');
    assert.equal(c.json.planCommit.length, 40);
  });
  test('preflight on a clean feature branch with a spec', () => {
    const r = run('preflight', 'specs/2026-12-07-pr-brief/spec.md');
    assert.equal(r.json.branch, 'feat/x');
    assert.equal(r.json.spec.status, 'approved');
    assert.ok(!r.json.problems.some((p) => p.includes('clean')), r.json.problems.join('\n'));
  });
  test('coverage exits 0 for a complete plan', () => {
    assert.equal(run('coverage', 'specs/2026-12-07-pr-brief/spec.md', 'specs/2026-12-07-pr-brief/plan.md').code, 0);
  });
  test('fixes starts and ends a round', () => {
    put('.claude/agent-runs/2026-12-07-pr-brief/fixes.md', fixes([row('ARCH-1', 'fix'), row('ARCH-2', 'fix')]));
    assert.equal(run('fixes', '2026-12-07-pr-brief', '--start-round').json.action, 'fix');
    put('.claude/agent-runs/2026-12-07-pr-brief/fixes.md', fixes([row('ARCH-1', 'closed'), row('ARCH-2', 'fix')]));
    const end = run('fixes', '2026-12-07-pr-brief', '--end-round');
    assert.equal(end.json.action, 'fix');
    const state = JSON.parse(readFileSync(join(repo, '.claude/agent-runs/2026-12-07-pr-brief/state.json'), 'utf8'));
    assert.deepEqual(state.fixRounds[0].closed, ['ARCH-1']);
  });
  test('checks with no changed package writes a summary', () => {
    const r = run('checks', '2026-12-07-pr-brief', 'evidence', '--base', 'HEAD');
    assert.equal(r.code, 0, JSON.stringify(r.json));
    assert.deepEqual(r.json.packages, []);
    assert.match(readFileSync(join(repo, r.json.dir, 'evidence.md'), 'utf8'), /# Evidence pack: 2026-12-07-pr-brief/);
    assert.equal(r.json.delta.length, 40, 'a started fix round gives the delta base');
    assert.match(readFileSync(join(repo, r.json.dir, 'evidence.md'), 'utf8'), /delta base \(start of the last fix round\)/);
  });
});
