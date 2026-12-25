import { FORBIDDEN_TRIGGER_EVENTS, FORK_GATE_CONDITION, JOB_TIMEOUT_MINUTES, RUNNER_RUN_COMMAND } from './constants.js';

/**
 * Pure rules for an exported GitHub Actions workflow (AC-17). The document is the parsed YAML as plain
 * data; parsing itself lives in `infrastructure/workflow-yaml.ts`. Every broken rule is reported, none
 * stops the others, so the wizard can list them all.
 */

export type WorkflowRuleId =
  | 'yaml_parse'
  | 'forbidden_trigger'
  | 'permissions'
  | 'fork_guard'
  | 'pinned_actions'
  | 'secrets'
  | 'base_config_restore'
  | 'upload_always'
  | 'timeout'
  | 'concurrency'
  | 'self_hosted'
  | 'run_expressions';

export interface WorkflowRuleViolation {
  id: WorkflowRuleId;
  message: string;
}

type Plain = Record<string, unknown>;

/** Permission scopes a DevDigest workflow may request, and the levels allowed for each. */
const ALLOWED_PERMISSIONS: Record<string, readonly string[]> = {
  contents: ['read'],
  'pull-requests': ['read', 'write'],
  actions: ['read'],
};

const ALLOWED_SECRET = 'OPENROUTER_API_KEY';
const FULL_SHA_ACTION = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+(?:\/[A-Za-z0-9_./-]+)?@[0-9a-f]{40}$/;
const RESTORE_COMMAND = 'git checkout "$BASE_SHA" -- .devdigest';
const UPLOAD_ACTION = 'actions/upload-artifact@';
function isPlain(value: unknown): value is Plain {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function jobsOf(doc: Plain): [string, Plain][] {
  if (!isPlain(doc.jobs)) return [];
  return Object.entries(doc.jobs).filter((entry): entry is [string, Plain] => isPlain(entry[1]));
}

function stepsOf(job: Plain): Plain[] {
  return Array.isArray(job.steps) ? job.steps.filter(isPlain) : [];
}

/** Every string scalar in the document, keys included. */
function collectStrings(value: unknown, out: string[] = []): string[] {
  if (typeof value === 'string') out.push(value);
  else if (Array.isArray(value)) value.forEach((v) => collectStrings(v, out));
  else if (isPlain(value)) {
    for (const [k, v] of Object.entries(value)) {
      out.push(k);
      collectStrings(v, out);
    }
  }
  return out;
}

/** True when a `secrets` key holding `inherit` appears anywhere in the document. */
function hasSecretsInherit(value: unknown): boolean {
  if (Array.isArray(value)) return value.some(hasSecretsInherit);
  if (!isPlain(value)) return false;
  return Object.entries(value).some(([k, v]) => (k === 'secrets' && v === 'inherit') || hasSecretsInherit(v));
}

/** Event names under `on:` for the string, list and map forms (`on` may parse as the key `true`). */
function triggerNames(doc: Plain): string[] {
  const on = doc.on ?? (doc as Record<string, unknown>)['true'];
  if (typeof on === 'string') return [on];
  if (Array.isArray(on)) return on.filter((v): v is string => typeof v === 'string');
  if (isPlain(on)) return Object.keys(on);
  return [];
}

function checkPermissionBlock(block: unknown, where: string, out: WorkflowRuleViolation[]): void {
  if (!isPlain(block)) {
    out.push({
      id: 'permissions',
      message: `${where}: permissions must list explicit scopes; a string such as write-all or read-all is not allowed`,
    });
    return;
  }
  for (const [scope, level] of Object.entries(block)) {
    const allowed = ALLOWED_PERMISSIONS[scope];
    if (!allowed || typeof level !== 'string' || !allowed.includes(level)) {
      out.push({ id: 'permissions', message: `${where}: permission ${scope}: ${String(level)} is not allowed` });
    }
  }
}

function checkPermissions(doc: Plain, out: WorkflowRuleViolation[]): void {
  if (doc.permissions === undefined) {
    out.push({ id: 'permissions', message: 'workflow: a top-level permissions block is required' });
  } else {
    checkPermissionBlock(doc.permissions, 'workflow', out);
  }
  for (const [name, job] of jobsOf(doc)) {
    if (job.permissions !== undefined) checkPermissionBlock(job.permissions, `job ${name}`, out);
  }
}

function checkConcurrency(doc: Plain, out: WorkflowRuleViolation[]): void {
  const candidates = [doc.concurrency, ...jobsOf(doc).map(([, job]) => job.concurrency)];
  const ok = candidates.some(
    (c) =>
      isPlain(c) &&
      typeof c.group === 'string' &&
      c.group.includes('pull_request.number') &&
      c['cancel-in-progress'] === true,
  );
  if (!ok) {
    out.push({
      id: 'concurrency',
      message: 'concurrency must group by the PR number and set cancel-in-progress: true',
    });
  }
}

function checkSteps(doc: Plain, out: WorkflowRuleViolation[]): void {
  let uploadFound = false;
  let restoreFound = false;
  for (const [name, job] of jobsOf(doc)) {
    const steps = stepsOf(job);
    const restoreIndex = steps.findIndex(
      (s) => s.id === 'trusted-config' && typeof s.run === 'string' && s.run.includes(RESTORE_COMMAND),
    );
    const runnerIndex = steps.findIndex((s) => typeof s.run === 'string' && s.run.includes(RUNNER_RUN_COMMAND));
    if (restoreIndex >= 0) restoreFound = true;
    if (runnerIndex >= 0 && (restoreIndex < 0 || restoreIndex > runnerIndex)) {
      out.push({
        id: 'base_config_restore',
        message: `job ${name}: the base .devdigest config must be restored (step trusted-config) before the runner starts`,
      });
    }
    for (const step of steps) {
      if (typeof step.uses === 'string') {
        if (!FULL_SHA_ACTION.test(step.uses)) {
          out.push({
            id: 'pinned_actions',
            message: `action ${step.uses} must be pinned as owner/repo@<40-character commit SHA>`,
          });
        }
        if (step.uses.startsWith(UPLOAD_ACTION)) {
          uploadFound = true;
          if (typeof step.if !== 'string' || step.if.trim() !== 'always()') {
            out.push({ id: 'upload_always', message: 'the artifact upload step must run with if: always()' });
          }
        }
      }
      if (typeof step.run === 'string') {
        if (step.run.includes('${{')) {
          out.push({
            id: 'run_expressions',
            message: 'no ${{ }} expression inside run:; pass values through env',
          });
        }
      }
      if (hasExpression(step.shell)) {
        out.push({ id: 'run_expressions', message: 'no ${{ }} expression inside shell:; use a fixed shell name' });
      }
    }
  }
  if (!restoreFound && !out.some((v) => v.id === 'base_config_restore')) {
    out.push({
      id: 'base_config_restore',
      message: 'a step with id trusted-config must restore .devdigest from the base commit',
    });
  }
  if (!uploadFound) {
    out.push({ id: 'upload_always', message: 'the workflow must upload the result artifact with if: always()' });
  }
}

/**
 * Deny by default: the job `if` must be exactly the fork condition, optionally inside one `${{ }}` wrapper
 * that spans the whole string. Any other text, including `GATE && x`, fails.
 */
function isForkGateOnly(condition: string): boolean {
  let text = condition.trim();
  if (text.startsWith('${{') && text.endsWith('}}')) text = text.slice(3, -2);
  if (text.includes('${{') || text.includes('}}')) return false;
  return text.trim().replace(/\s+/g, ' ') === FORK_GATE_CONDITION.replace(/\s+/g, ' ');
}

function hasExpression(value: unknown): boolean {
  return typeof value === 'string' && value.includes('${{');
}

/** `defaults.run.shell` and `defaults.run.working-directory` reach a shell, so no expression may sit there. */
function checkRunDefaults(defaults: unknown, where: string, out: WorkflowRuleViolation[]): void {
  if (!isPlain(defaults) || !isPlain(defaults.run)) return;
  for (const key of ['shell', 'working-directory']) {
    if (hasExpression(defaults.run[key])) {
      out.push({
        id: 'run_expressions',
        message: `${where}: no \${{ }} expression inside defaults.run.${key}; use a fixed value`,
      });
    }
  }
}

function checkJobs(doc: Plain, out: WorkflowRuleViolation[]): void {
  checkRunDefaults(doc.defaults, 'workflow', out);
  for (const [name, job] of jobsOf(doc)) {
    checkRunDefaults(job.defaults, `job ${name}`, out);
    if (job.uses !== undefined) {
      out.push({
        id: 'pinned_actions',
        message: `job ${name}: jobs may not call reusable workflows (jobs.<id>.uses)`,
      });
    }
    if (typeof job.if !== 'string' || !isForkGateOnly(job.if)) {
      out.push({ id: 'fork_guard', message: `job ${name}: the if condition must be exactly ${FORK_GATE_CONDITION}` });
    }
    const timeout = job['timeout-minutes'];
    if (typeof timeout !== 'number' || timeout > JOB_TIMEOUT_MINUTES) {
      out.push({ id: 'timeout', message: `job ${name}: timeout-minutes must be at most ${JOB_TIMEOUT_MINUTES}` });
    }
    if (JSON.stringify(job['runs-on'] ?? null).includes('self-hosted')) {
      out.push({ id: 'self_hosted', message: `job ${name}: self-hosted runners are not allowed` });
    }
  }
}

function checkSecrets(doc: Plain, out: WorkflowRuleViolation[]): void {
  const seen = new Set<string>();
  for (const text of collectStrings(doc)) {
    for (const match of text.matchAll(/\bsecrets\s*\.\s*([A-Za-z0-9_-]+)/g)) {
      if (match[1] !== ALLOWED_SECRET) seen.add(`secrets.${match[1]}`);
    }
    if (/\bsecrets\s*\[/.test(text)) seen.add('secrets[...]');
  }
  for (const ref of seen) {
    out.push({ id: 'secrets', message: `${ref} is not allowed: the only secret is ${ALLOWED_SECRET}` });
  }
  if (hasSecretsInherit(doc)) {
    out.push({ id: 'secrets', message: 'secrets: inherit is not allowed' });
  }
}

/**
 * Check a parsed workflow. `raw` is the source text, used only to report an empty file.
 * Returns every broken rule, in a stable order; an empty list means the workflow is acceptable.
 */
export function checkWorkflowRules(doc: unknown, raw: string): WorkflowRuleViolation[] {
  if (raw.trim() === '' || !isPlain(doc)) {
    return [{ id: 'yaml_parse', message: 'the workflow must be a YAML mapping' }];
  }
  const out: WorkflowRuleViolation[] = [];
  for (const event of triggerNames(doc)) {
    if ((FORBIDDEN_TRIGGER_EVENTS as readonly string[]).includes(event)) {
      out.push({ id: 'forbidden_trigger', message: `the trigger ${event} is not allowed` });
    }
  }
  checkPermissions(doc, out);
  checkJobs(doc, out);
  checkSteps(doc, out);
  checkSecrets(doc, out);
  checkConcurrency(doc, out);
  return out;
}
