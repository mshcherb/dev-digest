// Ported from upstream/lesson-7-lab/multiagents-finish:server/src/modules/ci/constants.ts
// (GHA only; CircleCI/Jenkins/CLI paths dropped; SHA pins, timeout 10 and github.token added).

/**
 * Shared constants for the CI export generators (manifest, slug, workflow).
 * Pure data: no I/O, no adapters.
 */

// `.devdigest/` on-disk layout (written into the TARGET repo by the export)

export const DEVDIGEST_DIR = '.devdigest';
export const AGENTS_DIR = `${DEVDIGEST_DIR}/agents`;
export const SKILLS_DIR = `${DEVDIGEST_DIR}/skills`;
export const MEMORY_FILE_PATH = `${DEVDIGEST_DIR}/memory.jsonl`;
export const RUNNER_DIR = `${DEVDIGEST_DIR}/runner`;
/** The bundled, self-contained agent-runner entry point: invoked directly, never via a marketplace action. */
export const RUNNER_ENTRY_PATH = `${RUNNER_DIR}/index.js`;
/** Command used by the review step of the generated workflow. */
export const RUNNER_RUN_COMMAND = `node ${RUNNER_ENTRY_PATH}`;

export function agentManifestPath(slug: string): string {
  return `${AGENTS_DIR}/${slug}.yaml`;
}

export function skillFilePath(slug: string): string {
  return `${SKILLS_DIR}/${slug}.md`;
}

// GitHub Actions workflow

/** Default install path for the generated GHA workflow. */
export const GHA_WORKFLOW_PATH = '.github/workflows/devdigest-review.yml';

/** The only `pull_request` event types the generated workflow may ever trigger on (AC-18). */
export const ALLOWED_PULL_REQUEST_EVENTS = ['opened', 'synchronize', 'reopened'] as const;
export type AllowedPullRequestEvent = (typeof ALLOWED_PULL_REQUEST_EVENTS)[number];

/** Default trigger selection (AC-18): `reopened` is off unless chosen. */
export const DEFAULT_PULL_REQUEST_EVENTS: readonly AllowedPullRequestEvent[] = ['opened', 'synchronize'];

/**
 * Event names that must NEVER appear in a generated workflow (AC-08, AC-18): they run with
 * base-repo secrets or fire on attacker-controlled text. Kept here so tests assert absence by name.
 */
export const FORBIDDEN_TRIGGER_EVENTS = [
  'issue_comment',
  'pull_request_review_comment',
  'pull_request_target',
  'workflow_run',
] as const;

/** The exact, least-privilege permission set of the generated workflow (AC-07). Order gives deterministic output. */
export const GHA_PERMISSIONS: readonly (readonly [string, 'read' | 'write'])[] = [
  ['contents', 'read'],
  ['pull-requests', 'write'],
];

/** Secret reference: never a literal value (AC-11). */
export const OPENROUTER_SECRET_EXPR = '${{ secrets.OPENROUTER_API_KEY }}';
/** The job token comes from the `github` context, so no second secret is referenced (AC-11, AC-17). */
export const GITHUB_TOKEN_EXPR = '${{ github.token }}';

/**
 * Condition gating the job so PRs from another repository never receive the secret (AC-08).
 * A same-repo check, not `head.repo.fork == false`: that flag is true for every PR of a repository that is
 * itself a GitHub fork, same-repo PRs included, so the job would never run there.
 */
export const FORK_GATE_CONDITION = 'github.event.pull_request.head.repo.full_name == github.repository';

/** GitHub Actions context expressions used in the generated workflow (non-secret). */
export const PR_HEAD_SHA_EXPR = '${{ github.event.pull_request.head.sha }}';
export const GITHUB_REPOSITORY_EXPR = '${{ github.repository }}';
export const PR_NUMBER_EXPR = '${{ github.event.pull_request.number }}';

/** Third-party actions pinned to a commit SHA, with the release the SHA belongs to (AC-09). */
export const GHA_ACTIONS = {
  checkout: {
    repo: 'actions/checkout',
    sha: '3d3c42e5aac5ba805825da76410c181273ba90b1',
    version: 'v7.0.1',
  },
  setupNode: {
    repo: 'actions/setup-node',
    sha: '8fccf151e3ba8038c300f83b40c8fd1e94f9c5ce',
    version: 'v7.2.0',
  },
  uploadArtifact: {
    repo: 'actions/upload-artifact',
    sha: 'cf430e030ddbb5b0abf93d22962f4752f3646cd9',
    version: 'v7.0.2',
  },
} as const;

/** Job timeout (AC-12). */
export const JOB_TIMEOUT_MINUTES = 10;

/** Name of the artifact the workflow uploads and the pull-based ingest downloads by name. */
export const CI_RESULT_ARTIFACT_NAME = 'devdigest-result';

/** File the agent-runner writes the result to; also the entry name inside the artifact zip. */
export const CI_RESULT_FILE_NAME = 'devdigest-result.json';

/** Values the runner's `resolvePostAs` accepts. */
export const POST_AS_VALUES = ['github_review', 'pr_comment', 'none'] as const;
export type CiPostAs = (typeof POST_AS_VALUES)[number];

/** Matches `CiExportInput.post_as` default and the runner fallback. */
export const DEFAULT_POST_AS: CiPostAs = 'github_review';
