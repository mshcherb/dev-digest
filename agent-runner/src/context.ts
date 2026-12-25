import { readFileSync } from 'node:fs';
import { RunnerError } from './errors.js';

/**
 * Resolves the PR context (owner/repo/number/title/body/fork) from the
 * GitHub-Actions-injected env vars + the standard `pull_request` event
 * payload — "the CI context" the runner assembles the diff + PR body/title
 * from (T8 action). `GITHUB_REPOSITORY` and `PR_NUMBER` are explicit env vars
 * the generated workflow sets (`server/src/modules/ci/workflow.ts`);
 * `GITHUB_EVENT_PATH` is a default GitHub Actions runtime var (always present)
 * pointing at the JSON payload for the triggering event, which carries the
 * (untrusted, author-controlled) PR title/body and the fork flag.
 */

export interface CiEnv {
  GITHUB_REPOSITORY?: string;
  PR_NUMBER?: string;
  GITHUB_EVENT_PATH?: string;
  GITHUB_REPOSITORY_ID?: string;
  GITHUB_RUN_ID?: string;
  GITHUB_RUN_ATTEMPT?: string;
  [key: string]: string | undefined;
}

export interface PrContext {
  owner: string;
  repo: string;
  prNumber: number;
  /** PR title (untrusted, author-controlled). */
  title: string;
  /** PR body/description (untrusted, author-controlled). */
  body: string;
  /** True when the PR head is a fork — informational only; the workflow
   *  itself is responsible for never scheduling this job for fork PRs. */
  isFork: boolean;
  /** Numeric repository id (`GITHUB_REPOSITORY_ID`); null when unset or malformed. */
  repoId: number | null;
  /** Actions run id (`GITHUB_RUN_ID`). */
  runId: number | null;
  /** Actions run attempt (`GITHUB_RUN_ATTEMPT`). */
  runAttempt: number | null;
  /** PR head commit (`pull_request.head.sha` of the event file). */
  headSha: string | null;
}

interface PullRequestEventPayload {
  pull_request?: {
    number?: number;
    title?: string;
    body?: string | null;
    head?: { sha?: string; repo?: { fork?: boolean } | null };
  };
}

function readEventPayload(
  eventPath: string | undefined,
  readFile: typeof readFileSync,
): PullRequestEventPayload | null {
  if (!eventPath) return null;
  let raw: string;
  try {
    raw = readFile(eventPath, 'utf8') as unknown as string;
  } catch {
    return null;
  }
  try {
    return JSON.parse(raw) as PullRequestEventPayload;
  } catch {
    return null;
  }
}

function positiveInt(value: string | undefined): number | null {
  if (!value) return null;
  const n = Number(value);
  return Number.isSafeInteger(n) && n > 0 ? n : null;
}

/** Identity fields that never throw: used by the failure path when the context is broken (AC-29). */
export interface CiIdentity {
  repo: string;
  repoId: number | null;
  prNumber: number | null;
  headSha: string | null;
  runId: number | null;
  runAttempt: number | null;
}

/** Best-effort identity from env + event file; every unresolved field is null. */
export function resolveIdentity(
  env: CiEnv,
  readFile: typeof readFileSync = readFileSync,
): CiIdentity {
  const pr = readEventPayload(env.GITHUB_EVENT_PATH, readFile)?.pull_request;
  return {
    repo: env.GITHUB_REPOSITORY ?? '',
    repoId: positiveInt(env.GITHUB_REPOSITORY_ID),
    prNumber: positiveInt(env.PR_NUMBER) ?? (typeof pr?.number === 'number' ? positiveInt(String(pr.number)) : null),
    headSha: typeof pr?.head?.sha === 'string' && pr.head.sha ? pr.head.sha : null,
    runId: positiveInt(env.GITHUB_RUN_ID),
    runAttempt: positiveInt(env.GITHUB_RUN_ATTEMPT),
  };
}

/** Resolve the PR context from env + (best-effort) event payload. */
export function resolvePrContext(
  env: CiEnv,
  readFile: typeof readFileSync = readFileSync,
): PrContext {
  const repository = env.GITHUB_REPOSITORY;
  if (!repository || !repository.includes('/')) {
    throw new RunnerError(
      `GITHUB_REPOSITORY must be set to "owner/name" (got: ${JSON.stringify(repository)})`,
    );
  }
  const [owner, repo] = repository.split('/', 2) as [string, string];

  const event = readEventPayload(env.GITHUB_EVENT_PATH, readFile);
  const pr = event?.pull_request;

  const prNumberRaw = env.PR_NUMBER ?? (pr?.number != null ? String(pr.number) : undefined);
  const prNumber = prNumberRaw ? Number(prNumberRaw) : NaN;
  if (!Number.isInteger(prNumber) || prNumber <= 0) {
    throw new RunnerError(
      `PR_NUMBER must resolve to a positive integer (env PR_NUMBER=${JSON.stringify(env.PR_NUMBER)}, event pull_request.number=${JSON.stringify(pr?.number)})`,
    );
  }

  return {
    owner,
    repo,
    prNumber,
    title: pr?.title ?? '',
    body: pr?.body ?? '',
    isFork: pr?.head?.repo?.fork ?? false,
    repoId: positiveInt(env.GITHUB_REPOSITORY_ID),
    runId: positiveInt(env.GITHUB_RUN_ID),
    runAttempt: positiveInt(env.GITHUB_RUN_ATTEMPT),
    headSha: typeof pr?.head?.sha === 'string' && pr.head.sha ? pr.head.sha : null,
  };
}
