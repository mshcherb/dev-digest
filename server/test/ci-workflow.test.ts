// Covers:
// - workflow name, pull_request-only trigger with the chosen types, exact permissions (AC-07, AC-18)
// - fork guard on the single job and no forbidden trigger words (AC-08)
// - every action pinned to a 40-hex SHA with the version comment, Node 22, zip artifact upload (AC-09)
// - .devdigest restored from the base SHA before the run step (AC-10)
// - skip notice and trusted-config condition when the base has no runner (AC-91)
// - secrets, env values and the always() artifact upload (AC-11)
// - job id/name, timeout 10 minutes, per-PR concurrency with cancel-in-progress (AC-12)
// - no ${{ }} expression inside any run: script (AC-83)
// - post_as forwarding with fallback; workflow file path and editable flag
import { parse } from 'yaml';
import { describe, expect, it } from 'vitest';
import { FORBIDDEN_TRIGGER_EVENTS, GHA_WORKFLOW_PATH, RUNNER_ENTRY_PATH } from '../src/modules/ci/domain/constants.js';
import { buildGhaWorkflowFile, buildGhaWorkflowYaml } from '../src/modules/ci/domain/workflow.js';

interface Step {
  name?: string;
  id?: string;
  if?: string;
  uses?: string;
  run?: string;
  env?: Record<string, string>;
  with?: Record<string, unknown>;
}
interface Workflow {
  name: string;
  on: Record<string, { types: string[] }>;
  permissions: Record<string, string>;
  concurrency: { group: string; 'cancel-in-progress': boolean };
  jobs: Record<
    string,
    { name: string; if: string; 'timeout-minutes': number; 'runs-on': string; steps: Step[] }
  >;
}

function load(options?: Parameters<typeof buildGhaWorkflowYaml>[0]): { text: string; wf: Workflow; steps: Step[] } {
  const text = buildGhaWorkflowYaml(options);
  const wf = parse(text) as Workflow;
  return { text, wf, steps: wf.jobs.review!.steps };
}

const restoreStep = (steps: Step[]) => steps.find((s) => s.id === 'trusted-config')!;
const runStep = (steps: Step[]) => steps.find((s) => s.run === `node ${RUNNER_ENTRY_PATH}`)!;
const uploadStep = (steps: Step[]) => steps.find((s) => s.uses?.startsWith('actions/upload-artifact@'))!;

describe('AC-07: name, trigger and permissions', () => {
  it('AC-07: is named DevDigest Review and triggers only on pull_request with the default types', () => {
    const { wf } = load();
    expect(wf.name).toBe('DevDigest Review');
    expect(Object.keys(wf.on)).toEqual(['pull_request']);
    // AC-18: default is opened + synchronize, reopened is off.
    expect(wf.on.pull_request!.types).toEqual(['opened', 'synchronize']);
  });

  it('AC-07: uses exactly the selected activity types', () => {
    expect(load({ triggers: ['opened', 'synchronize', 'reopened'] }).wf.on.pull_request!.types).toEqual([
      'opened',
      'synchronize',
      'reopened',
    ]);
    expect(load({ triggers: ['reopened'] }).wf.on.pull_request!.types).toEqual(['reopened']);
  });

  it('AC-18: drops unknown and comment triggers and falls back to the default set', () => {
    const { wf, text } = load({ triggers: ['issue_comment', 'pull_request_review_comment'] });
    expect(wf.on.pull_request!.types).toEqual(['opened', 'synchronize']);
    expect(text).not.toContain('issue_comment');
  });

  it('AC-07: permissions are exactly contents read and pull-requests write', () => {
    expect(load().wf.permissions).toEqual({ contents: 'read', 'pull-requests': 'write' });
  });
});

describe('AC-08: fork guard', () => {
  it('AC-08: the single job runs only when the PR head is in this repository', () => {
    const { wf } = load();
    // one job, gated by the same-repo check so PRs from other forks are skipped
    expect(Object.keys(wf.jobs)).toEqual(['review']);
    // the condition is the same-repo check, which also holds in a repository that is itself a fork
    expect(wf.jobs.review!.if).toBe('github.event.pull_request.head.repo.full_name == github.repository');
  });

  it('AC-08: no forbidden trigger word appears anywhere in the text', () => {
    const { text } = load({ triggers: ['opened', 'synchronize', 'reopened'] });
    for (const word of [
      'pull_request_target',
      'workflow_run',
      'issue_comment',
      'pull_request_review_comment',
      ...FORBIDDEN_TRIGGER_EVENTS,
    ]) {
      expect(text).not.toContain(word);
    }
  });
});

describe('AC-09: pinned actions', () => {
  it('AC-09: every uses: is owner/repo@<40 hex>', () => {
    const { steps } = load();
    const uses = steps.map((s) => s.uses).filter((u): u is string => typeof u === 'string');
    expect(uses).toHaveLength(3);
    for (const u of uses) {
      expect(u).toMatch(/^[\w.-]+\/[\w.-]+@[0-9a-f]{40}$/);
    }
  });

  it('AC-09: uses the three exact SHAs with their version comments', () => {
    const { text, steps } = load();
    expect(steps.map((s) => s.uses).filter(Boolean)).toEqual([
      'actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1',
      'actions/setup-node@8fccf151e3ba8038c300f83b40c8fd1e94f9c5ce',
      'actions/upload-artifact@cf430e030ddbb5b0abf93d22962f4752f3646cd9',
    ]);
    expect(text).toMatch(/actions\/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7\.0\.1/);
    expect(text).toMatch(/actions\/setup-node@8fccf151e3ba8038c300f83b40c8fd1e94f9c5ce # v7\.2\.0/);
    expect(text).toMatch(/actions\/upload-artifact@cf430e030ddbb5b0abf93d22962f4752f3646cd9 # v7\.0\.2/);
  });

  it('AC-09: sets up Node 22 and uploads as a zip artifact (no archive key)', () => {
    const { text, steps } = load();
    expect(steps.find((s) => s.uses?.startsWith('actions/setup-node@'))!.with!['node-version']).toBe('22');
    expect(text).not.toContain('archive:');
  });
});

describe('AC-10: trusted base config', () => {
  it('AC-10: restores .devdigest from the base SHA before the run step', () => {
    const { steps } = load();
    const restore = restoreStep(steps);
    expect(restore).toBeDefined();
    expect(steps.indexOf(restore)).toBeLessThan(steps.indexOf(runStep(steps)));
    expect(restore.env!.BASE_SHA).toBe('${{ github.event.pull_request.base.sha }}');
    expect(restore.run).toContain('git checkout "$BASE_SHA" -- .devdigest');
  });
});

describe('AC-91: base without runner', () => {
  it('AC-91: prints the notice and skips the runner unless the config is trusted', () => {
    const { steps } = load();
    expect(restoreStep(steps).run).toContain(
      'DevDigest is not installed on the base branch yet: merge the setup PR first',
    );
    expect(runStep(steps).if).toBe("steps.trusted-config.outputs.trusted == 'true'");
  });
});

describe('AC-11: secrets, env and artifact', () => {
  it('AC-11: passes the key from its secret and the job token from github.token', () => {
    const env = runStep(load().steps).env!;
    expect(env.OPENROUTER_API_KEY).toBe('${{ secrets.OPENROUTER_API_KEY }}');
    expect(env.GITHUB_TOKEN).toBe('${{ github.token }}');
  });

  it('AC-11: no other secret is referenced and no literal key is present', () => {
    const { text } = load();
    expect([...new Set(text.match(/secrets\.[A-Za-z0-9_]+/g))]).toEqual(['secrets.OPENROUTER_API_KEY']);
    expect(text).not.toMatch(/sk-[A-Za-z0-9]/);
  });

  it('AC-11: repository, PR number and post mode are env values', () => {
    const env = runStep(load().steps).env!;
    expect(env.GITHUB_REPOSITORY).toBe('${{ github.repository }}');
    expect(env.PR_NUMBER).toBe('${{ github.event.pull_request.number }}');
    expect(env.DEVDIGEST_POST_AS).toBe('github_review');
  });

  it('AC-11: uploads devdigest-result.json as devdigest-result with if always()', () => {
    const upload = uploadStep(load().steps);
    expect(upload.if).toBe('always()');
    expect(upload.with!.name).toBe('devdigest-result');
    expect(upload.with!.path).toBe('devdigest-result.json');
  });

  it('AC-11: forwards post_as and falls back to github_review for unknown values', () => {
    expect(runStep(load({ postAs: 'pr_comment' }).steps).env!.DEVDIGEST_POST_AS).toBe('pr_comment');
    expect(runStep(load({ postAs: 'none' }).steps).env!.DEVDIGEST_POST_AS).toBe('none');
    expect(runStep(load({ postAs: 'send-to-slack' }).steps).env!.DEVDIGEST_POST_AS).toBe('github_review');
  });
});

describe('AC-12: job and concurrency', () => {
  it('AC-12: job id review, name DevDigest Review, timeout 10 minutes', () => {
    const job = load().wf.jobs.review!;
    expect(job.name).toBe('DevDigest Review');
    expect(job['timeout-minutes']).toBe(10);
  });

  it('AC-12: one run per PR, cancelling the older in-progress run', () => {
    const { concurrency } = load().wf;
    expect(concurrency.group).toContain('${{ github.event.pull_request.number }}');
    expect(concurrency['cancel-in-progress']).toBe(true);
  });
});

describe('AC-83: no event data in run scripts', () => {
  it('AC-83: no run: value contains a ${{ expression', () => {
    const { steps } = load();
    const scripts = steps.map((s) => s.run).filter((r): r is string => typeof r === 'string');
    expect(scripts.length).toBeGreaterThanOrEqual(2);
    for (const script of scripts) {
      expect(script).not.toContain('${{');
    }
  });

  it('AC-83: head_ref is never used', () => {
    expect(load().text).not.toContain('github.head_ref');
  });
});

describe('buildGhaWorkflowFile', () => {
  it('E-3: is an editable (source: plan G4 "Workflow file", upstream default path) file at .github/workflows/devdigest-review.yml with the generated text', () => {
    const file = buildGhaWorkflowFile();
    expect(file.path).toBe('.github/workflows/devdigest-review.yml');
    expect(file.path).toBe(GHA_WORKFLOW_PATH);
    expect(file.editable).toBe(true);
    expect(file.contents).toBe(buildGhaWorkflowYaml());
  });
});
