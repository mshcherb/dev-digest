// Adapted from upstream/lesson-7-lab/multiagents-finish:server/src/modules/ci/workflow.ts
// (GHA generator only; SHA-pinned actions, timeout 10, AC-91 notice, github.token, default triggers opened+synchronize).
import {
  ALLOWED_PULL_REQUEST_EVENTS,
  CI_RESULT_ARTIFACT_NAME,
  CI_RESULT_FILE_NAME,
  DEFAULT_POST_AS,
  DEFAULT_PULL_REQUEST_EVENTS,
  FORK_GATE_CONDITION,
  GHA_ACTIONS,
  GHA_PERMISSIONS,
  GHA_WORKFLOW_PATH,
  GITHUB_REPOSITORY_EXPR,
  GITHUB_TOKEN_EXPR,
  JOB_TIMEOUT_MINUTES,
  OPENROUTER_SECRET_EXPR,
  POST_AS_VALUES,
  PR_HEAD_SHA_EXPR,
  PR_NUMBER_EXPR,
  RUNNER_RUN_COMMAND,
  type AllowedPullRequestEvent,
  type CiPostAs,
} from './constants.js';
import type { GeneratedFile } from './types.js';

/**
 * Pure GitHub Actions workflow generator. Every invariant below is load-bearing security:
 *
 *  - `permissions:` is exactly `contents: read` + `pull-requests: write` (AC-07).
 *  - The event is the plain `pull_request`, and the job is skipped for PRs from another repository (AC-08).
 *  - `on:` only lists whitelisted `pull_request` activity types (AC-18).
 *  - Third-party actions are pinned to a commit SHA, with the release in a comment (AC-09).
 *  - `.devdigest/` is restored from the base commit before the runner starts (AC-10, AC-91).
 *  - The only secret referenced is the OpenRouter key; the job token is `github.token` (AC-11).
 *  - No `run:` script holds a `${{ }}` expression: values arrive through `env` (AC-83).
 */

export interface GhaWorkflowOptions {
  /**
   * Requested `pull_request` activity types. Filtered down to `ALLOWED_PULL_REQUEST_EVENTS`
   * (defense in depth); falls back to `DEFAULT_PULL_REQUEST_EVENTS` when nothing valid remains.
   */
  triggers?: readonly string[];
  /** Requested post mode, forwarded as `DEVDIGEST_POST_AS`; falls back to the default when unknown. */
  postAs?: string;
}

/** Whitelist-filter and de-duplicate requested triggers, keeping the canonical order. */
function normalizeTriggers(triggers: readonly string[] | undefined): AllowedPullRequestEvent[] {
  const requested = triggers && triggers.length > 0 ? triggers : DEFAULT_PULL_REQUEST_EVENTS;
  const requestedSet = new Set(requested);
  const filtered = ALLOWED_PULL_REQUEST_EVENTS.filter((event) => requestedSet.has(event));
  return filtered.length > 0 ? filtered : [...DEFAULT_PULL_REQUEST_EVENTS];
}

/** Whitelist-filter the requested `post_as`, falling back to the default. */
function normalizePostAs(postAs: string | undefined): CiPostAs {
  return (POST_AS_VALUES as readonly string[]).includes(postAs ?? '') ? (postAs as CiPostAs) : DEFAULT_POST_AS;
}

/**
 * Fixed script with no interpolation (BASE_SHA comes from the step env). A PR could otherwise edit
 * `.devdigest/` and have its own reviewer approve it, so the PR copy is replaced by the base copy.
 * A step output tells whether a trusted runner exists on the base at all (AC-10, AC-91).
 */
const RESTORE_TRUSTED_CONFIG_SCRIPT = [
  'set -euo pipefail',
  'git fetch --no-tags --depth=1 origin "$BASE_SHA"',
  'if git cat-file -e "$BASE_SHA:.devdigest/runner" 2>/dev/null; then',
  '  rm -rf .devdigest',
  '  git checkout "$BASE_SHA" -- .devdigest',
  '  echo "trusted=true" >> "$GITHUB_OUTPUT"',
  'else',
  '  echo "::notice::DevDigest is not installed on the base branch yet: merge the setup PR first"',
  '  echo "trusted=false" >> "$GITHUB_OUTPUT"',
  'fi',
]
  .map((line) => `          ${line}`)
  .join('\n');

/** Build the `permissions:` block text from the canonical constant list. */
function buildPermissionsBlock(): string {
  return GHA_PERMISSIONS.map(([key, value]) => `  ${key}: ${value}`).join('\n');
}

/** `uses:` value pinned to a SHA, followed by the release as a comment (AC-09). */
function pinned(action: { repo: string; sha: string; version: string }): string {
  return `${action.repo}@${action.sha} # ${action.version}`;
}

/** Generate the GitHub Actions workflow YAML. */
export function buildGhaWorkflowYaml(options: GhaWorkflowOptions = {}): string {
  const triggers = normalizeTriggers(options.triggers);
  const postAs = normalizePostAs(options.postAs);
  const permissionsBlock = buildPermissionsBlock();

  return `name: DevDigest Review

on:
  pull_request:
    types: [${triggers.join(', ')}]

permissions:
${permissionsBlock}

# One review per PR at a time; a new push cancels the stale run.
concurrency:
  group: devdigest-review-\${{ github.event.pull_request.number }}
  cancel-in-progress: true

jobs:
  review:
    name: DevDigest Review
    runs-on: ubuntu-latest
    timeout-minutes: ${JOB_TIMEOUT_MINUTES}
    # PRs from another repository (forks) never receive the API key or the token: this job runs only
    # when the PR head branch lives in this repository.
    # The workflow uses the plain 'pull_request' event only.
    if: ${FORK_GATE_CONDITION}
    steps:
      - name: Checkout PR head
        uses: ${pinned(GHA_ACTIONS.checkout)}
        with:
          ref: ${PR_HEAD_SHA_EXPR}
          fetch-depth: 0

      # Review with the BASE branch's DevDigest config, never the PR's own.
      - name: Use trusted DevDigest config from base
        id: trusted-config
        env:
          BASE_SHA: \${{ github.event.pull_request.base.sha }}
        run: |
${RESTORE_TRUSTED_CONFIG_SCRIPT}

      - name: Setup Node.js
        uses: ${pinned(GHA_ACTIONS.setupNode)}
        with:
          node-version: '22'

      - name: Run DevDigest review
        if: steps.trusted-config.outputs.trusted == 'true'
        env:
          OPENROUTER_API_KEY: ${OPENROUTER_SECRET_EXPR}
          GITHUB_TOKEN: ${GITHUB_TOKEN_EXPR}
          GITHUB_REPOSITORY: ${GITHUB_REPOSITORY_EXPR}
          PR_NUMBER: ${PR_NUMBER_EXPR}
          DEVDIGEST_POST_AS: ${postAs}
        run: ${RUNNER_RUN_COMMAND}

      - name: Upload review result artifact
        if: always()
        uses: ${pinned(GHA_ACTIONS.uploadArtifact)}
        with:
          name: ${CI_RESULT_ARTIFACT_NAME}
          path: ${CI_RESULT_FILE_NAME}
`;
}

/** `buildGhaWorkflowYaml` wrapped as an installable file at the default path. */
export function buildGhaWorkflowFile(options: GhaWorkflowOptions = {}): GeneratedFile {
  return {
    path: GHA_WORKFLOW_PATH,
    contents: buildGhaWorkflowYaml(options),
    editable: true,
  };
}
