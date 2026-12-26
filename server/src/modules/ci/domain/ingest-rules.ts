// New for this repo: pure rules of the CI pull ingest (AC-35 … AC-50, AC-86, AC-88, AC-103). Domain types only.
import { CI_RESULT_ARTIFACT_NAME, GHA_WORKFLOW_PATH } from './constants.js';
import type { Installation } from './installation.js';

/** Listing and download limits of one refresh, shared by all repositories (AC-35, NFR-03). */
export const MAX_RUNS_PER_REPO = 30;
export const MAX_ARTIFACT_LISTINGS = 30;
export const MAX_ARTIFACT_DOWNLOADS = 20;
export const MAX_ZIP_BYTES = 1024 * 1024;
export const MAX_RESULT_BYTES = 2 * 1024 * 1024;
export const JOB_URL_PREFIX = 'https://github.com/';

/** One completed workflow run, as GitHub's run metadata reports it. */
export interface IngestRun {
  id: number;
  attempt: number;
  event: string;
  path: string;
  headSha: string;
  /** Null while the run is queued or in progress (AC-46). */
  conclusion: string | null;
  startedAt: Date;
  htmlUrl: string;
  repositoryId: number;
  headRepositoryId: number | null;
  pullNumbers: number[];
}

/** The fields of `devdigest-result.json` the ingest reads (a structural mirror of the shared contract). */
export interface IngestArtifact {
  status: 'succeeded' | 'failed';
  error: string | null;
  repo_id: number | null;
  pr_number: number | null;
  commit_sha: string | null;
  run_id: number | null;
  run_attempt: number | null;
  agent: string | null;
  agent_slug: string | null;
  agent_version: number | null;
  provider: string | null;
  model: string | null;
  runner_version: string;
  dependencies: Record<string, string> | null;
  verdict: string | null;
  score: number | null;
  blockers: number | null;
  findings_count: number;
  critical: number;
  warning: number;
  suggestion: number;
  tokens_in: number | null;
  tokens_out: number | null;
  cost_usd: number | null;
  duration_ms: number | null;
  findings: {
    severity: string;
    category: string;
    title: string;
    file: string;
    start_line: number;
    end_line: number;
    confidence: number;
    rationale: string;
    suggestion: string | null;
  }[];
}

export interface IngestArtifactRef {
  id: number;
  name: string;
  digest: string | null;
  expired: boolean;
}

/** Key of one run attempt inside a repository. */
export const runKey = (runId: number, attempt: number): string => `${runId}:${attempt}`;

/** Rule names, also the text after "Rejected by ingest: ". */
export const RULES = {
  noInstallation: 'no matching installation',
  repository: 'repository id does not match the installation',
  headRepository: 'head repository differs from the repository',
  event: 'event is not pull_request',
  path: 'workflow path is not the DevDigest workflow',
  sha: 'commit SHA does not match the run',
  artifactRepository: 'artifact repository id does not match the run',
  runId: 'artifact run id does not match the run',
  attempt: 'artifact attempt does not match the run',
  slug: 'agent slug does not match the installation',
  pullRequest: 'pull request is not one of the run',
  schema: 'result does not match the schema',
  zipLayout: 'zip must hold only devdigest-result.json',
  zipTooLarge: 'zip is larger than 1 MB',
  resultTooLarge: 'result is larger than 2 MB',
  digest: 'digest does not match the download',
  notFound: 'artifact not found',
  zipCorrupt: 'zip cannot be read',
  json: 'result is not valid JSON',
} as const;

export const REASON_EXPIRED = 'artifact expired';

/** Completed runs only (AC-46), newest first, without the attempts already stored or seen (AC-35). */
export function selectNewRuns<T extends Pick<IngestRun, 'id' | 'attempt' | 'conclusion' | 'startedAt'>>(
  runs: readonly T[],
  knownKeys: ReadonlySet<string>,
): T[] {
  return runs
    .filter((r) => r.conclusion !== null && !knownKeys.has(runKey(r.id, r.attempt)))
    .sort((a, b) => b.startedAt.getTime() - a.startedAt.getTime() || b.id - a.id || b.attempt - a.attempt);
}

/** Listing and download budget of one refresh. Spent across all repositories. */
export class RefreshBudget {
  private listings: number;
  private downloads: number;
  constructor(limits: { listings?: number; downloads?: number } = {}) {
    this.listings = limits.listings ?? MAX_ARTIFACT_LISTINGS;
    this.downloads = limits.downloads ?? MAX_ARTIFACT_DOWNLOADS;
  }
  /** Whether a download is still allowed; checked before an artifact listing that could not be followed. */
  canDownload(): boolean {
    return this.downloads > 0;
  }
  takeListing(): boolean {
    if (this.listings <= 0) return false;
    this.listings -= 1;
    return true;
  }
  takeDownload(): boolean {
    if (this.downloads <= 0) return false;
    this.downloads -= 1;
    return true;
  }
}

export interface ConclusionPlan {
  /** Whether the run's artifacts are listed at all (never for `skipped`, AC-86). */
  listArtifacts: boolean;
  /** What a run without a result becomes. */
  withoutResult: 'seen' | 'failed';
}

/** AC-45, AC-86. */
export function classifyConclusion(conclusion: string | null): ConclusionPlan {
  switch (conclusion) {
    case 'success':
    case 'cancelled':
      return { listArtifacts: true, withoutResult: 'seen' };
    case 'failure':
    case 'timed_out':
      return { listArtifacts: true, withoutResult: 'failed' };
    default:
      // `skipped`, and conclusions the product does not know: remember the run, call nothing.
      return { listArtifacts: false, withoutResult: 'seen' };
  }
}

/** First broken run-metadata rule, or null (AC-36). */
export function checkRunMetadata(
  run: Pick<IngestRun, 'repositoryId' | 'headRepositoryId' | 'event' | 'path'>,
  installation: Pick<Installation, 'repoGithubId'>,
): string | null {
  if (run.repositoryId !== installation.repoGithubId) return RULES.repository;
  if (run.headRepositoryId !== run.repositoryId) return RULES.headRepository;
  if (run.event !== 'pull_request') return RULES.event;
  if (run.path !== GHA_WORKFLOW_PATH) return RULES.path;
  return null;
}

/** AC-50: the installation whose export PR merged last, at or before the run started. */
export function linkInstallation<T extends Pick<Installation, 'mergedAt' | 'workflowVersion'>>(
  run: Pick<IngestRun, 'startedAt'>,
  linkable: readonly T[],
): T | null {
  let best: T | null = null;
  for (const i of linkable) {
    if (i.mergedAt === null || i.mergedAt.getTime() > run.startedAt.getTime()) continue;
    if (
      best === null ||
      best.mergedAt === null ||
      i.mergedAt.getTime() > best.mergedAt.getTime() ||
      (i.mergedAt.getTime() === best.mergedAt.getTime() && i.workflowVersion > best.workflowVersion)
    ) {
      best = i;
    }
  }
  return best;
}

/**
 * First broken rule between the artifact and the run (AC-36, AC-103), or null. A failed artifact cannot always
 * resolve a field: a null there is not a mismatch. A succeeded one must carry every field.
 */
export function checkArtifact(
  artifact: Pick<IngestArtifact, 'status' | 'commit_sha' | 'repo_id' | 'run_id' | 'run_attempt' | 'agent_slug' | 'pr_number'>,
  run: Pick<IngestRun, 'headSha' | 'repositoryId' | 'id' | 'attempt' | 'pullNumbers'>,
  installation: Pick<Installation, 'agentSlug'>,
): string | null {
  const lenient = artifact.status === 'failed';
  const differs = <V>(value: V | null, expected: V): boolean => (value === null ? !lenient : value !== expected);
  if (differs(artifact.commit_sha, run.headSha)) return RULES.sha;
  if (differs(artifact.repo_id, run.repositoryId)) return RULES.artifactRepository;
  if (differs(artifact.run_id, run.id)) return RULES.runId;
  if (differs(artifact.run_attempt, run.attempt)) return RULES.attempt;
  if (differs(artifact.agent_slug, installation.agentSlug)) return RULES.slug;
  // AC-103: with a PR list, the artifact's number must be one of them; an empty list is not cross-checked.
  if (run.pullNumbers.length > 0) {
    const n = artifact.pr_number;
    if (n === null ? !lenient : !run.pullNumbers.includes(n)) return RULES.pullRequest;
  }
  return null;
}

/** AC-88: the job link comes from the run metadata only, and only on github.com. */
export function jobUrlFrom(run: Pick<IngestRun, 'htmlUrl'>): string | null {
  return run.htmlUrl.startsWith(JOB_URL_PREFIX) ? run.htmlUrl : null;
}

/** The artifact's PR number when its result was accepted, else the run's first PR (AC-37, AC-45). */
export function prNumberFor(
  run: Pick<IngestRun, 'pullNumbers'>,
  artifact?: Pick<IngestArtifact, 'pr_number'> | null,
): number | null {
  return artifact?.pr_number ?? run.pullNumbers[0] ?? null;
}

/** The artifact of a run's listing that carries the result. */
export function findResultArtifact<T extends Pick<IngestArtifactRef, 'name'>>(artifacts: readonly T[]): T | null {
  return artifacts.find((a) => a.name === CI_RESULT_ARTIFACT_NAME) ?? null;
}

/** Text stored in the failed row of a rejected run (AC-37). */
export const rejectedError = (rule: string): string => `Rejected by ingest: ${rule}`;
/** Text stored for a failed run without a result (AC-45). */
export const noArtifactError = (conclusion: string | null): string => `No result artifact (conclusion: ${conclusion ?? 'unknown'})`;
