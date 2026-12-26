// Covers the workflow validator, one failing case per rule (AC-17) and the generated workflow passing
// for every trigger subset and post mode (AC-07, AC-08, AC-09, AC-10, AC-11, AC-12, AC-83, NFR-10).
import { describe, expect, it } from 'vitest';
import { ALLOWED_PULL_REQUEST_EVENTS, FORK_GATE_CONDITION } from '../src/modules/ci/domain/constants.js';
import { buildGhaWorkflowYaml } from '../src/modules/ci/domain/workflow.js';
import { checkWorkflowRules } from '../src/modules/ci/domain/workflow-rules.js';
import { assertWorkflowValid, checkWorkflowYaml } from '../src/modules/ci/infrastructure/workflow-yaml.js';
import { AppError } from '../src/kernel/errors.js';

const GOOD = buildGhaWorkflowYaml();

/** Replace `from` by `to` in the generated workflow; fails loudly when the generator changed. */
function mutate(from: string, to: string, source = GOOD): string {
  if (!source.includes(from)) throw new Error(`fixture drift: ${from}`);
  return source.replace(from, to);
}

function ids(text: string): string[] {
  return checkWorkflowYaml(text).map((v) => v.id);
}

describe('workflow rules: the generated workflow', () => {
  const subsets: string[][] = [];
  for (let mask = 1; mask < 8; mask++) {
    subsets.push(ALLOWED_PULL_REQUEST_EVENTS.filter((_, i) => mask & (1 << i)));
  }

  it('AC-07: all 7 trigger subsets x 3 post modes pass the validator', () => {
    const failures: string[] = [];
    for (const triggers of subsets) {
      for (const postAs of ['github_review', 'pr_comment', 'none']) {
        const found = checkWorkflowYaml(buildGhaWorkflowYaml({ triggers, postAs }));
        if (found.length > 0) failures.push(`${triggers.join('+')}/${postAs}: ${found.map((f) => f.id).join(',')}`);
      }
    }
    // no generated variant breaks a rule
    expect(failures).toEqual([]);
  });

  it('AC-17: assertWorkflowValid accepts the default workflow', () => {
    // a good workflow does not throw
    expect(() => assertWorkflowValid(GOOD)).not.toThrow();
  });
});

describe('workflow rules: one failing case per rule', () => {
  it('AC-17: broken YAML gives yaml_parse', () => {
    // an unparsable document reports only the parse failure
    expect(ids('jobs: [unclosed')).toEqual(['yaml_parse']);
  });

  it('AC-17: duplicate keys give yaml_parse', () => {
    // a repeated key is an error, never a silent override
    expect(ids(mutate('name: DevDigest Review\n', 'name: a\nname: b\n'))).toContain('yaml_parse');
  });

  it('AC-17: a non-mapping document gives yaml_parse', () => {
    // a bare scalar is not a workflow
    expect(ids('just text')).toEqual(['yaml_parse']);
  });

  it('AC-08: pull_request_target gives forbidden_trigger', () => {
    // pull_request_target runs with base secrets and is forbidden
    expect(ids(mutate('pull_request:', 'pull_request_target:'))).toContain('forbidden_trigger');
  });

  it('AC-08: issue_comment next to pull_request gives forbidden_trigger', () => {
    const text = mutate('on:\n  pull_request:', 'on:\n  issue_comment:\n    types: [created]\n  pull_request:');
    // an extra forbidden event is caught even when pull_request stays
    expect(ids(text)).toContain('forbidden_trigger');
  });

  it('AC-08: the list form of on: is checked too', () => {
    const text = mutate('on:\n  pull_request:\n    types: [opened, synchronize]\n', 'on: [pull_request, workflow_run]\n');
    // a workflow_run in the list form is forbidden as well
    expect(ids(text)).toContain('forbidden_trigger');
  });

  it('AC-07: permissions write-all gives permissions', () => {
    // a blanket string permission is refused
    expect(ids(mutate('permissions:\n  contents: read\n  pull-requests: write', 'permissions: write-all'))).toContain(
      'permissions',
    );
  });

  it('AC-07: read-all gives permissions', () => {
    // read-all is a string form too and is refused
    expect(ids(mutate('permissions:\n  contents: read\n  pull-requests: write', 'permissions: read-all'))).toContain(
      'permissions',
    );
  });

  it('AC-07: an extra scope such as contents: write gives permissions', () => {
    // contents may only be read
    expect(ids(mutate('contents: read', 'contents: write'))).toContain('permissions');
  });

  it('AC-07: actions: read and no other new scope is allowed', () => {
    // actions: read is on the allowed list
    expect(ids(mutate('pull-requests: write', 'pull-requests: write\n  actions: read'))).toEqual([]);
    // id-token is not
    expect(ids(mutate('pull-requests: write', 'pull-requests: write\n  id-token: write'))).toContain('permissions');
  });

  it('AC-07: a missing permissions block gives permissions', () => {
    // without a block the token falls back to the repository default, which may be write
    expect(ids(mutate('permissions:\n  contents: read\n  pull-requests: write\n', ''))).toContain('permissions');
  });

  it('AC-08: a job if without the fork condition gives fork_guard', () => {
    // dropping the guard lets fork PRs reach the key
    expect(ids(mutate(`if: ${FORK_GATE_CONDITION}`, 'if: true'))).toContain('fork_guard');
  });

  it('AC-17: a bypassable fork condition gives fork_guard', () => {
    // each of these keeps the text of the guard but lets a fork PR through
    const bypasses = [
      `${FORK_GATE_CONDITION} || true`,
      `(${FORK_GATE_CONDITION}) || true`,
      `!(${FORK_GATE_CONDITION})`,
      `!${FORK_GATE_CONDITION}`,
      `${FORK_GATE_CONDITION} == false || true`,
      `true || ${FORK_GATE_CONDITION}`,
      `${FORK_GATE_CONDITION}x`,
    ];
    for (const condition of bypasses) {
      expect(ids(mutate(`if: ${FORK_GATE_CONDITION}`, `if: ${condition}`)), condition).toContain('fork_guard');
    }
  });

  it('AC-08: the old head.repo.fork condition gives fork_guard', () => {
    // head.repo.fork is true for every PR of a repository that is itself a fork, so the job would never run
    const old = 'github.event.pull_request.head.repo.fork == false';
    expect(ids(mutate(`if: ${FORK_GATE_CONDITION}`, `if: ${old}`))).toContain('fork_guard');
  });

  it('AC-08: the reversed same-repo comparison gives fork_guard', () => {
    // deny by default: only the exact text of the gate is accepted, even an equivalent form is not
    const reversed = 'github.repository == github.event.pull_request.head.repo.full_name';
    expect(ids(mutate(`if: ${FORK_GATE_CONDITION}`, `if: ${reversed}`))).toContain('fork_guard');
  });

  it('AC-08: the fork condition combined with && also gives fork_guard', () => {
    // deny by default: only the exact gate is accepted, an extra conjunct is not
    const text = mutate(`if: ${FORK_GATE_CONDITION}`, `if: github.actor != 'bot' && ${FORK_GATE_CONDITION}`);
    expect(ids(text)).toContain('fork_guard');
  });

  it('AC-17: nested, wrapped or combined fork conditions give fork_guard', () => {
    const G = FORK_GATE_CONDITION;
    const bypasses = [
      `(true && ${G} && true) == false`,
      `false == (true && ${G} && true)`,
      `format('{0}', true && ${G} && true) != 'x'`,
      '${{ 1 }} && ' + G + ' && ${{ 1 }}',
      `${G} && always()`,
      `${G} && true`,
    ];
    for (const condition of bypasses) {
      expect(ids(mutate(`if: ${G}`, `if: ${condition}`)), condition).toContain('fork_guard');
    }
  });

  it('AC-17: the exact gate, wrapped or with extra spaces, passes', () => {
    const G = FORK_GATE_CONDITION;
    const spaced = G.replace(/ /g, '   ');
    for (const condition of [G, '${{ ' + G + ' }}', '${{' + G + '}}', spaced]) {
      expect(ids(mutate(`if: ${G}`, `if: ${condition}`)), condition).not.toContain('fork_guard');
    }
  });

  it('AC-09: a tag pin gives pinned_actions', () => {
    // actions/checkout@v4 is a movable tag
    expect(ids(mutate(/actions\/checkout@[0-9a-f]{40}/.exec(GOOD)![0], 'actions/checkout@v4'))).toContain(
      'pinned_actions',
    );
  });

  it('AC-09: a local action gives pinned_actions', () => {
    // a ./ action would run code from the PR checkout
    expect(ids(mutate(/uses: actions\/setup-node@[0-9a-f]{40}/.exec(GOOD)![0], 'uses: ./.github/actions/x'))).toContain(
      'pinned_actions',
    );
  });

  it('AC-11: another secret gives secrets', () => {
    // only the OpenRouter key may be referenced
    expect(ids(mutate('${{ github.token }}', '${{ secrets.NPM_TOKEN }}'))).toContain('secrets');
  });

  it('AC-11: a bracket secret reference gives secrets', () => {
    // secrets['X'] is the same leak in another spelling
    expect(ids(mutate('${{ github.token }}', "${{ secrets['NPM_TOKEN'] }}"))).toContain('secrets');
  });

  it('AC-11: secrets: inherit gives secrets', () => {
    // inherit hands every secret to the called workflow
    expect(ids(mutate('    steps:\n', '    secrets: inherit\n    steps:\n'))).toContain('secrets');
  });

  it('AC-11: the OpenRouter secret alone is fine', () => {
    // the allowed secret does not trigger the rule
    expect(ids(GOOD)).not.toContain('secrets');
  });

  it('AC-10: a missing trusted-config step gives base_config_restore', () => {
    // without the restore, the PR could replace its own reviewer config
    expect(ids(mutate('id: trusted-config', 'id: other'))).toContain('base_config_restore');
  });

  it('AC-10: a restore that runs after the runner gives base_config_restore', () => {
    const lines = GOOD.split('\n');
    const first = lines.findIndex((l) => l.includes('Use trusted DevDigest config from base'));
    const next = lines.findIndex((l) => l.includes('- name: Setup Node.js'));
    const run = lines.findIndex((l) => l.includes('- name: Run DevDigest review'));
    const upload = lines.findIndex((l) => l.includes('- name: Upload review result artifact'));
    const reordered = [
      ...lines.slice(0, first - 1),
      ...lines.slice(next, upload),
      ...lines.slice(first - 1, next),
      ...lines.slice(upload),
    ].join('\n');
    // sanity: the runner step is still present and now comes first
    expect(run).toBeGreaterThan(first);
    // restore after the runner is refused
    expect(ids(reordered)).toContain('base_config_restore');
  });

  it('AC-11: an upload step without always() gives upload_always', () => {
    // a failed run would leave no artifact for the ingest
    expect(ids(mutate('if: always()', 'if: success()'))).toContain('upload_always');
  });

  it('AC-11: no upload step at all gives upload_always', () => {
    const text = mutate(/\n      - name: Upload review result artifact[\s\S]*$/.exec(GOOD)![0], '\n');
    // the upload step is required
    expect(ids(text)).toContain('upload_always');
  });

  it('AC-12: a timeout above 10 gives timeout', () => {
    // the job limit is 10 minutes
    expect(ids(mutate('timeout-minutes: 10', 'timeout-minutes: 11'))).toContain('timeout');
  });

  it('AC-12: a missing timeout gives timeout', () => {
    // without a limit the job could run for six hours
    expect(ids(mutate('    timeout-minutes: 10\n', ''))).toContain('timeout');
  });

  it('AC-12: a timeout of exactly 10 is accepted', () => {
    // the limit is inclusive
    expect(ids(GOOD)).not.toContain('timeout');
  });

  it('AC-12: concurrency without cancel-in-progress gives concurrency', () => {
    // a new push must cancel the stale run
    expect(ids(mutate('cancel-in-progress: true', 'cancel-in-progress: false'))).toContain('concurrency');
  });

  it('AC-12: a concurrency group that ignores the PR number gives concurrency', () => {
    // one group for all PRs would cancel unrelated reviews
    expect(ids(mutate('devdigest-review-${{ github.event.pull_request.number }}', 'devdigest-review'))).toContain(
      'concurrency',
    );
  });

  it('AC-12: no concurrency block gives concurrency', () => {
    const text = mutate(/# One review per PR[\s\S]*?cancel-in-progress: true\n/.exec(GOOD)![0], '');
    // the block is required
    expect(ids(text)).toContain('concurrency');
  });

  it('NFR-10: runs-on self-hosted gives self_hosted', () => {
    // a self-hosted runner would put the key on a shared machine
    expect(ids(mutate('runs-on: ubuntu-latest', 'runs-on: [self-hosted, linux]'))).toContain('self_hosted');
  });

  it('AC-83: a PR title expression inside run: gives run_expressions', () => {
    const text = mutate('set -euo pipefail', 'echo "${{ github.event.pull_request.title }}"');
    // event text spliced into a script is shell injection
    expect(ids(text)).toContain('run_expressions');
  });

  it('AC-83: github.head_ref and inputs inside run: give run_expressions', () => {
    // a branch name is attacker controlled
    expect(ids(mutate('set -euo pipefail', 'echo ${{ github.head_ref }}'))).toContain('run_expressions');
    // so is a dispatch input
    expect(ids(mutate('set -euo pipefail', 'echo ${{ inputs.name }}'))).toContain('run_expressions');
  });

  it('AC-83: dumping or indexing the github context inside run: gives run_expressions', () => {
    // whole-context dumps carry the PR title, body and branch names
    const dumps = [
      'echo ${{ toJSON(github) }}',
      'echo ${{ toJSON(github.event) }}',
      "echo ${{ github['event'] }}",
      "echo ${{ format('{0}', github.event.pull_request.body) }}",
      'echo ${{ GITHUB.EVENT.pull_request.title }}',
    ];
    for (const dump of dumps) {
      expect(ids(mutate('set -euo pipefail', dump)), dump).toContain('run_expressions');
    }
  });

  it('AC-83: any ${{ inside run: gives run_expressions, even indirect or safe-looking', () => {
    // indirection through env, step or job outputs, string literals holding }}, and fixed fields all fail
    const exprs = [
      'echo ${{ env.T }}',
      'echo ${{ steps.x.outputs.y }}',
      'echo ${{ needs.a.outputs.b }}',
      "echo ${{ format('}}{0}', github.event.pull_request.title) }}",
      'echo ${{ github.sha }}',
    ];
    for (const expr of exprs) {
      expect(ids(mutate('set -euo pipefail', expr)), expr).toContain('run_expressions');
    }
  });

  it('AC-83: the same expression under env is fine', () => {
    // env is the safe way to pass event data
    expect(ids(GOOD)).toEqual([]);
  });
});

describe('workflow rules: reusable workflows and shell expressions', () => {
  const REUSABLE = 'uses: owner/repo/.github/workflows/x.yml@main\n    ';

  it('AC-17: a job-level uses (reusable workflow) gives pinned_actions', () => {
    // the job calls an unpinned reusable workflow
    const text = mutate('timeout-minutes: 10', `${REUSABLE}timeout-minutes: 10`);
    expect(ids(text)).toContain('pinned_actions');
  });

  it('AC-17: a job-level uses with secrets: inherit is rejected', () => {
    // both the call and the secret hand-over are reported
    const text = mutate('timeout-minutes: 10', `${REUSABLE}secrets: inherit\n    timeout-minutes: 10`);
    expect(ids(text)).toEqual(expect.arrayContaining(['pinned_actions', 'secrets']));
  });

  it('AC-17: a SHA-pinned job-level uses without timeout-minutes is still rejected', () => {
    // pinning does not make a reusable workflow call acceptable
    const sha = 'a'.repeat(40);
    const text = mutate('timeout-minutes: 10', `uses: owner/repo/.github/workflows/x.yml@${sha}`);
    expect(ids(text)).toContain('pinned_actions');
  });

  it('AC-83: an expression in a step shell gives run_expressions', () => {
    // a step shell built from an event value
    const text = mutate('timeout-minutes: 10', 'timeout-minutes: 10').replace(
      /(\n\s+)- name: /,
      (m, ws) => `${ws}- shell: \${{ github.head_ref }}${ws}  run: echo hi${m}`,
    );
    expect(ids(text)).toContain('run_expressions');
  });

  it('AC-83: an expression in workflow defaults.run.shell or working-directory gives run_expressions', () => {
    // workflow-level defaults reach every run step
    for (const key of ['shell', 'working-directory']) {
      const text = mutate('jobs:', `defaults:\n  run:\n    ${key}: \${{ github.event.pull_request.title }}\njobs:`);
      expect(ids(text)).toContain('run_expressions');
    }
  });

  it('AC-83: an expression in job defaults.run.shell or working-directory gives run_expressions', () => {
    // job-level defaults reach the job run steps
    for (const key of ['shell', 'working-directory']) {
      const text = mutate(
        'timeout-minutes: 10',
        `defaults:\n      run:\n        ${key}: \${{ github.head_ref }}\n    timeout-minutes: 10`,
      );
      expect(ids(text)).toContain('run_expressions');
    }
  });

  it('AC-83: a fixed shell and working-directory are fine', () => {
    // literal values carry no event data
    const text = mutate('jobs:', 'defaults:\n  run:\n    shell: bash\n    working-directory: .\njobs:');
    expect(ids(text)).toEqual([]);
  });
});

describe('workflow rules: API', () => {
  it('AC-17: assertWorkflowValid throws ci_workflow_invalid with every rule in details', () => {
    const text = mutate('timeout-minutes: 10', 'timeout-minutes: 99', mutate('pull_request:', 'pull_request_target:'));
    let caught: unknown;
    try {
      assertWorkflowValid(text);
    } catch (err) {
      caught = err;
    }
    // the error carries the code and both broken rules
    expect(caught).toBeInstanceOf(AppError);
    const err = caught as AppError;
    // the code maps to 422 and details list the rules by id
    expect({
      code: err.code,
      rules: (err.details as { rules: { id: string }[] }).rules.map((r) => r.id),
    }).toEqual({ code: 'ci_workflow_invalid', rules: ['forbidden_trigger', 'timeout'] });
  });

  it('AC-17: the message joins every rule text', () => {
    let message = '';
    try {
      assertWorkflowValid(mutate('timeout-minutes: 10', 'timeout-minutes: 99'));
    } catch (err) {
      message = (err as Error).message;
    }
    // the human message names the broken limit
    expect(message).toContain('timeout-minutes must be at most 10');
  });

  it('AC-17: checkWorkflowRules reports an empty text as yaml_parse', () => {
    // an empty file is not a workflow
    expect(checkWorkflowRules(null, '')).toEqual([{ id: 'yaml_parse', message: 'the workflow must be a YAML mapping' }]);
  });
});
