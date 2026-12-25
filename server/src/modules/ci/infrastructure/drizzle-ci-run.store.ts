// Drizzle store of ingested CI runs. A run is written in ONE transaction with its review, findings and trace, and
// every insert is `onConflictDoNothing` so a second refresh over the same attempt adds nothing (AC-44).
// Every artifact string is cleaned (AC-42); a Drizzle error is wrapped so statement parameters never reach a log.
import { and, eq, inArray } from 'drizzle-orm';
import type { Db } from '../../../db/client.js';
import * as t from '../../../db/schema.js';
import type { AcceptedRun, CiRunStore, FailedRun, SeenRun } from '../application/ports.js';
import { jobUrlFrom, runKey } from '../domain/ingest-rules.js';
import { cleanText } from '../domain/text-clean.js';
import { buildCiTrace } from './ci-trace.mapper.js';
import { CiStoreError } from './ci-store.error.js';

const clean = (value: string | null): string | null => (value === null ? null : cleanText(value));

export class DrizzleCiRunStore implements CiRunStore {
  constructor(private readonly db: Db) {}

  async knownKeys(
    workspaceId: string,
    repoGithubId: number,
    attempts: readonly { runId: number; attempt: number }[],
  ): Promise<Set<string>> {
    if (attempts.length === 0) return new Set();
    const ids = [...new Set(attempts.map((a) => a.runId))];
    try {
      const runs = await this.db
        .select({ id: t.agentRuns.actionsRunId, attempt: t.agentRuns.actionsRunAttempt })
        .from(t.agentRuns)
        .where(
          and(
            eq(t.agentRuns.workspaceId, workspaceId),
            eq(t.agentRuns.ciRepoGithubId, repoGithubId),
            inArray(t.agentRuns.actionsRunId, ids),
          ),
        );
      const seen = await this.db
        .select({ id: t.ciSeenRuns.actionsRunId, attempt: t.ciSeenRuns.actionsRunAttempt })
        .from(t.ciSeenRuns)
        .where(
          and(
            eq(t.ciSeenRuns.workspaceId, workspaceId),
            eq(t.ciSeenRuns.repoGithubId, repoGithubId),
            inArray(t.ciSeenRuns.actionsRunId, ids),
          ),
        );
      return new Set(
        [...runs, ...seen].flatMap((r) => (r.id === null || r.attempt === null ? [] : [runKey(r.id, r.attempt)])),
      );
    } catch (err) {
      throw new CiStoreError(err);
    }
  }

  async saveAccepted(workspaceId: string, record: AcceptedRun): Promise<boolean> {
    const { artifact, installation, run, prNumber } = record;
    try {
      return await this.db.transaction(async (tx) => {
        const [inserted] = await tx
          .insert(t.agentRuns)
          .values({
            workspaceId,
            agentId: installation.agentId,
            ranAt: run.startedAt,
            provider: clean(artifact.provider),
            model: clean(artifact.model),
            durationMs: artifact.duration_ms,
            tokensIn: artifact.tokens_in,
            tokensOut: artifact.tokens_out,
            costUsd: artifact.cost_usd,
            status: 'done',
            source: 'ci',
            findingsCount: artifact.findings_count,
            score: artifact.score,
            blockers: artifact.blockers,
            multiRunId: null,
            agentName: clean(artifact.agent),
            agentVersion: artifact.agent_version,
            ciInstallationId: installation.id,
            ciRepo: installation.repo,
            ciRepoGithubId: installation.repoGithubId,
            externalPrNumber: prNumber,
            actionsRunId: run.id,
            actionsRunAttempt: run.attempt,
            actionsJobUrl: jobUrlFrom(run),
            commitSha: clean(artifact.commit_sha),
            runnerVersion: clean(artifact.runner_version),
            verdict: clean(artifact.verdict),
          })
          .onConflictDoNothing()
          .returning({ id: t.agentRuns.id });
        if (!inserted) return false;

        // AC-41 / AC-94: a review and findings only when the PR is imported right now.
        const pr = prNumber === null ? undefined : await this.importedPr(tx, workspaceId, installation.repo, prNumber);
        if (pr) {
          await tx.update(t.agentRuns).set({ prId: pr.id }).where(eq(t.agentRuns.id, inserted.id));
          const [review] = await tx
            .insert(t.reviews)
            .values({
              workspaceId,
              prId: pr.id,
              agentId: installation.agentId,
              runId: inserted.id,
              kind: 'review',
              verdict: clean(artifact.verdict),
              score: artifact.score,
              model: clean(artifact.model),
            })
            .returning({ id: t.reviews.id });
          if (review && artifact.findings.length > 0) {
            await tx.insert(t.findings).values(
              artifact.findings.map((f) => ({
                reviewId: review.id,
                file: cleanText(f.file),
                startLine: f.start_line,
                endLine: f.end_line,
                severity: f.severity,
                category: cleanText(f.category),
                title: cleanText(f.title),
                rationale: cleanText(f.rationale),
                suggestion: clean(f.suggestion),
                confidence: f.confidence,
              })),
            );
          }
        }
        // The trace is written in the same transaction: a run is never `done` without it.
        await tx
          .insert(t.runTraces)
          .values({ runId: inserted.id, trace: buildCiTrace(record) })
          .onConflictDoNothing();
        return true;
      });
    } catch (err) {
      throw new CiStoreError(err);
    }
  }

  async saveFailed(workspaceId: string, record: FailedRun): Promise<boolean> {
    const { artifact, installation, run } = record;
    try {
      const rows = await this.db
        .insert(t.agentRuns)
        .values({
          workspaceId,
          agentId: installation?.agentId ?? null,
          ranAt: run.startedAt,
          provider: clean(artifact?.provider ?? null),
          model: clean(artifact?.model ?? null),
          durationMs: artifact?.duration_ms ?? null,
          tokensIn: artifact?.tokens_in ?? null,
          tokensOut: artifact?.tokens_out ?? null,
          costUsd: artifact?.cost_usd ?? null,
          status: 'failed',
          error: cleanText(record.error),
          source: 'ci',
          multiRunId: null,
          agentName: clean(artifact?.agent ?? null),
          agentVersion: artifact?.agent_version ?? null,
          ciInstallationId: installation?.id ?? null,
          ciRepo: record.repo,
          ciRepoGithubId: record.repoGithubId,
          externalPrNumber: record.prNumber,
          actionsRunId: run.id,
          actionsRunAttempt: run.attempt,
          actionsJobUrl: jobUrlFrom(run),
          // The head SHA comes from GitHub's run metadata, not from the artifact.
          commitSha: run.headSha,
          runnerVersion: clean(artifact?.runner_version ?? null),
        })
        .onConflictDoNothing()
        .returning({ id: t.agentRuns.id });
      return rows.length > 0;
    } catch (err) {
      throw new CiStoreError(err);
    }
  }

  async saveSeen(workspaceId: string, record: SeenRun): Promise<boolean> {
    try {
      const rows = await this.db
        .insert(t.ciSeenRuns)
        .values({
          workspaceId,
          repoGithubId: record.repoGithubId,
          actionsRunId: record.run.id,
          actionsRunAttempt: record.run.attempt,
          conclusion: record.run.conclusion,
          reason: cleanText(record.reason),
        })
        .onConflictDoNothing()
        .returning({ id: t.ciSeenRuns.id });
      return rows.length > 0;
    } catch (err) {
      throw new CiStoreError(err);
    }
  }

  /** The workspace's imported PR `owner/name#number`, or undefined. */
  private async importedPr(
    tx: Pick<Db, 'select'>,
    workspaceId: string,
    repo: string,
    number: number,
  ): Promise<{ id: string } | undefined> {
    const [row] = await tx
      .select({ id: t.pullRequests.id })
      .from(t.pullRequests)
      .innerJoin(t.repos, eq(t.repos.id, t.pullRequests.repoId))
      .where(
        and(
          eq(t.pullRequests.workspaceId, workspaceId),
          eq(t.repos.workspaceId, workspaceId),
          eq(t.repos.fullName, repo),
          eq(t.pullRequests.number, number),
        ),
      );
    return row;
  }
}
