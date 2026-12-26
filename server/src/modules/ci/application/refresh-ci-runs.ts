// New for this repo: one refresh of the CI results. Pulls the completed GitHub Actions runs of every repository that
// has a pending or merged export, verifies each result against the run metadata and stores it (AC-35 … AC-51).
import type { Installation } from '../domain/installation.js';
import { installationsToReplace } from '../domain/installation.js';
import { parseRepoSlug } from '../domain/helpers.js';
import {
  MAX_RUNS_PER_REPO,
  MAX_ZIP_BYTES,
  REASON_EXPIRED,
  RULES,
  RefreshBudget,
  checkArtifact,
  checkRunMetadata,
  classifyConclusion,
  findResultArtifact,
  linkInstallation,
  noArtifactError,
  prNumberFor,
  rejectedError,
  selectNewRuns,
  type IngestRun,
} from '../domain/ingest-rules.js';
import { storableError } from './export-ci.js';
import type {
  ArtifactReader,
  CiRunStore,
  Clock,
  GitHubIngest,
  InstallationRepository,
  Logger,
  RefreshResult,
} from './ports.js';

/** AC-48: the likely cause shown next to a repository error. */
const PERMISSION_HINT = 'Check that the GitHub token has the Actions (read) permission for this repository.';

interface RepoCounters {
  listed: number;
  stored: number;
  skipped: number;
  rejected: number;
}

export class RefreshCiRuns {
  /** AC-102: one running refresh per workspace; a second caller gets the same promise. */
  private readonly running = new Map<string, Promise<RefreshResult>>();

  constructor(
    private readonly deps: {
      installations: InstallationRepository;
      runs: CiRunStore;
      github: GitHubIngest;
      reader: ArtifactReader;
      clock: Clock;
      logger: Logger;
    },
  ) {}

  execute(workspaceId: string): Promise<RefreshResult> {
    const existing = this.running.get(workspaceId);
    if (existing) return existing;
    const started = this.refresh(workspaceId).finally(() => this.running.delete(workspaceId));
    this.running.set(workspaceId, started);
    return started;
  }

  private async refresh(workspaceId: string): Promise<RefreshResult> {
    const { installations, logger } = this.deps;
    const result: RefreshResult = { repos_checked: 0, stored: 0, skipped: 0, rejected: 0, rejects: [], errors: [] };
    // AC-35: only pr_open and merged installations are polled, one pass per repository.
    const byRepo = new Map<number, Installation[]>();
    for (const i of await installations.listPolled(workspaceId)) {
      byRepo.set(i.repoGithubId, [...(byRepo.get(i.repoGithubId) ?? []), i]);
    }
    const budget = new RefreshBudget();
    for (const [repoGithubId, group] of byRepo) {
      const repo = group[0]!.repo;
      const startedAt = this.deps.clock.now().getTime();
      const counters: RepoCounters = { listed: 0, stored: 0, skipped: 0, rejected: 0 };
      const rejects: RefreshResult['rejects'] = [];
      result.repos_checked += 1;
      try {
        await this.refreshRepo(workspaceId, repoGithubId, group, budget, counters, rejects);
      } catch (err) {
        // AC-48: this repository fails, the others go on and nothing stored is touched.
        result.errors.push({ repo, message: `${storableError(err)}. ${PERMISSION_HINT}` });
        logger.warn({ repo, error: storableError(err) }, 'ci refresh: repository failed');
      }
      result.stored += counters.stored;
      result.skipped += counters.skipped;
      result.rejected += counters.rejected;
      result.rejects.push(...rejects);
      // NFR-08: one line per repository, counts and rule names only.
      logger.info(
        {
          repo,
          listed: counters.listed,
          stored: counters.stored,
          skipped: counters.skipped,
          rejected: counters.rejected,
          rejects: rejects.map((r) => r.reason),
          durationMs: this.deps.clock.now().getTime() - startedAt,
        },
        'ci refresh: repository checked',
      );
    }
    return result;
  }

  private async refreshRepo(
    workspaceId: string,
    repoGithubId: number,
    group: Installation[],
    budget: RefreshBudget,
    counters: RepoCounters,
    rejects: RefreshResult['rejects'],
  ): Promise<void> {
    const { installations, runs, github, reader, clock } = this.deps;
    const repo = group[0]!.repo;
    const ref = parseRepoSlug(repo);

    await this.syncPullRequests(workspaceId, ref, group);

    const listing = await github.listRuns(ref, MAX_RUNS_PER_REPO);
    // AC-84: no workflow file yet is "no runs yet", not an error.
    if (listing.found) {
      counters.listed = listing.runs.length;
      const known = await runs.knownKeys(
        workspaceId,
        repoGithubId,
        listing.runs.map((r) => ({ runId: r.id, attempt: r.attempt })),
      );
      const fresh = selectNewRuns(listing.runs, known);
      const linkable = fresh.length > 0 ? await installations.listLinkable(workspaceId, repoGithubId) : [];

      const seen = async (run: IngestRun, reason: string) => {
        await runs.saveSeen(workspaceId, { repoGithubId, run, reason });
        counters.skipped += 1;
      };
      const reject = async (run: IngestRun, linked: Installation | null, rule: string) => {
        await runs.saveFailed(workspaceId, {
          repo,
          repoGithubId,
          installation: linked,
          run,
          error: rejectedError(rule),
          prNumber: prNumberFor(run),
          artifact: null,
        });
        counters.rejected += 1;
        rejects.push({ repo, actions_run_id: run.id, reason: rule });
      };

      for (const run of fresh) {
        const plan = classifyConclusion(run.conclusion);
        // AC-86: no artifact call for `skipped` (nor for conclusions the product does not know).
        if (!plan.listArtifacts) {
          await seen(run, `conclusion ${run.conclusion ?? 'unknown'}`);
          continue;
        }
        // AC-50 / AC-36: run-metadata rules before any artifact call.
        const linked = linkInstallation(run, linkable);
        const broken = linked === null ? RULES.noInstallation : checkRunMetadata(run, linked);
        if (broken !== null) {
          await reject(run, linked, broken);
          continue;
        }
        if (linked === null) continue;
        // NFR-03: budgets are shared by all repositories; what is left waits for the next refresh.
        if (!budget.canDownload() || !budget.takeListing()) break;

        const found = findResultArtifact(await github.listArtifacts(ref, run.id));
        if (found === null) {
          if (plan.withoutResult === 'seen') {
            await seen(run, 'no result artifact');
          } else {
            // AC-45
            await runs.saveFailed(workspaceId, {
              repo,
              repoGithubId,
              installation: linked,
              run,
              error: noArtifactError(run.conclusion),
              prNumber: prNumberFor(run),
              artifact: null,
            });
            counters.stored += 1;
          }
          continue;
        }
        const expired = async () => {
          // AC-49: no CI run; counted as skipped and listed with its reason.
          await runs.saveSeen(workspaceId, { repoGithubId, run, reason: REASON_EXPIRED });
          counters.skipped += 1;
          rejects.push({ repo, actions_run_id: run.id, reason: REASON_EXPIRED });
        };
        if (found.expired) {
          await expired();
          continue;
        }
        budget.takeDownload();
        const download = await github.download(ref, found.id, MAX_ZIP_BYTES);
        if (!download.ok) {
          if (download.problem === 'expired') await expired();
          else await reject(run, linked, download.problem === 'too_large' ? RULES.zipTooLarge : RULES.notFound);
          continue;
        }
        const read = reader.read(download.bytes, found.digest);
        if (!read.ok) {
          await reject(run, linked, read.rule);
          continue;
        }
        const rule = checkArtifact(read.artifact, run, linked);
        if (rule !== null) {
          await reject(run, linked, rule);
          continue;
        }
        const prNumber = prNumberFor(run, read.artifact);
        if (read.artifact.status === 'failed') {
          // The runner itself reported a failure (AC-29): a failed row with its error.
          await runs.saveFailed(workspaceId, {
            repo,
            repoGithubId,
            installation: linked,
            run,
            error: read.artifact.error ?? 'The runner reported a failure',
            prNumber,
            artifact: read.artifact,
          });
          counters.stored += 1;
          continue;
        }
        const saved = await runs.saveAccepted(workspaceId, {
          installation: linked,
          run,
          artifact: read.artifact,
          digest: read.digest,
          prNumber,
        });
        if (saved) counters.stored += 1;
      }
    }
    const now = clock.now();
    for (const i of group) await installations.touchSynced(workspaceId, i.id, now);
  }

  /** AC-47 / AC-27: each pr_open installation follows its export PR; a merge replaces older agents' installs. */
  private async syncPullRequests(workspaceId: string, ref: ReturnType<typeof parseRepoSlug>, group: Installation[]): Promise<void> {
    const { installations, github } = this.deps;
    const merged: { installation: Installation; mergedAt: Date }[] = [];
    for (const i of group) {
      if (i.status !== 'pr_open' || i.prNumber === null) continue;
      const state = await github.prState(ref, i.prNumber);
      if (state.merged) merged.push({ installation: i, mergedAt: state.mergedAt ?? this.deps.clock.now() });
      else if (state.state === 'closed') await installations.markClosed(workspaceId, i.id);
    }
    // Oldest merge first, so the newest one is the one left standing.
    merged.sort((a, b) => a.mergedAt.getTime() - b.mergedAt.getTime());
    const current = new Map(group.map((i) => [i.id, i]));
    for (const { installation, mergedAt } of merged) {
      await installations.markMerged(workspaceId, installation.id, mergedAt);
      current.set(installation.id, { ...installation, status: 'merged', mergedAt });
      const others = [...current.values()].filter((i) => i.id !== installation.id);
      const replaced = installationsToReplace(others, installation.agentId).filter(
        (i) => i.mergedAt === null || i.mergedAt.getTime() <= mergedAt.getTime(),
      );
      if (replaced.length > 0) {
        await installations.markReplaced(workspaceId, replaced.map((i) => i.id));
        for (const i of replaced) current.set(i.id, { ...i, status: 'replaced' });
      }
    }
  }
}
