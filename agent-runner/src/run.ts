import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import type { LLMProvider, GitHubReviewPayload, CiResultArtifact, Verdict } from '@devdigest/shared';
import { reviewPullRequest, toReviewPayload, gateTriggered, countBlockers } from '@devdigest/reviewer-core';
import { loadManifest } from './manifest.js';
import type { AgentManifest } from './manifest.js';
import { loadSkillBodies } from './skills.js';
import { resolvePrContext, resolveIdentity, type CiEnv } from './context.js';
import { parseUnifiedDiff, stripIgnoredFiles } from './diff.js';
import { fetchPrDiff, postGithubReview, postPrComment, type FetchLike } from './github.js';
import { buildSucceededArtifact, buildFailedArtifact } from './artifact.js';
import { guardLlm } from './llm-guard.js';
import { redact } from './redact.js';
import { RunnerError } from './errors.js';

/**
 * `runCi` — the runner's single orchestration entry point. Mirrors the
 * pipeline a local studio review runs (assemblePrompt/wrapUntrusted →
 * completeStructured → groundFindings, all INSIDE `reviewPullRequest`) so CI
 * and local stay in parity: this file never re-implements any of that — it
 * only resolves CI-specific inputs (manifest, skills, diff, PR context) and
 * hands them to the SAME reviewer-core engine the studio calls.
 *
 * Deterministic gate (AC-31): the verdict, blocker count and exit code come
 * from `countBlockers`/`gateTriggered` + the manifest's `ci_fail_on` over the
 * GROUNDED findings, never from the model's self-reported verdict.
 *
 * Failure path (AC-29): any failure before the result is ready (manifest,
 * skills, context, missing key, diff, model call, oversized diff) writes a
 * `failed` artifact with the identity resolved so far, posts nothing and
 * returns exit code 1. A failure while POSTING is different (AC-82): the
 * artifact stays `succeeded` and carries `post_error`.
 *
 * CI is always single-pass (AC-85) and never sends `APPROVE` (AC-81).
 */

/** Shown in the posted body when ignored files were cut from the diff (AC-33). */
export const IGNORED_FILES_NOTICE =
  "Files under .devdigest/ and .github/workflows/ were not reviewed; the base branch's DevDigest configuration was used.";

export type PostAs = 'github_review' | 'pr_comment' | 'none';

export interface RunCiDeps {
  /** Directory containing `agents/` and `skills/` (checked-in `.devdigest/`). */
  devdigestDir: string;
  env: CiEnv;
  /** Injected LLM provider — `OpenRouterProvider` in production, a stub in tests. */
  llm: LLMProvider;
  /** How to post the result — `'github_review' | 'pr_comment' | 'none'` (AC-24). */
  postAs: PostAs;
  /** Absolute path to write the `CiResultArtifact` JSON to. */
  resultPath: string;
  fetchImpl?: FetchLike;
  readFile?: typeof readFileSync;
  readDir?: typeof readdirSync;
  writeFile?: typeof writeFileSync;
  now?: () => number;
  /** Log sink (the CLI passes a redacting one). */
  log?: (line: string) => void;
  /**
   * Override diff retrieval (tests supply a fixture diff directly instead of
   * hitting the GitHub API). Defaults to `fetchPrDiff` via the GitHub REST API.
   */
  fetchDiff?: (
    ctx: { owner: string; repo: string; prNumber: number },
    token: string,
    fetchImpl: FetchLike,
  ) => Promise<string>;
}

export interface RunCiSuccess {
  ok: true;
  exitCode: number;
  artifact: CiResultArtifact;
  posted: { kind: PostAs; payload?: GitHubReviewPayload };
  blockers: number;
  gateTriggered: boolean;
  error?: undefined;
}

export interface RunCiFailure {
  ok: false;
  exitCode: 1;
  /** The `failed` artifact that was written (AC-29). */
  artifact: CiResultArtifact;
  posted: null;
  blockers?: undefined;
  gateTriggered?: undefined;
  /** Redacted, at most 500 characters. */
  error: string;
}

export type RunCiResult = RunCiSuccess | RunCiFailure;

function verdictOf(findingsCount: number, triggered: boolean): Verdict {
  if (findingsCount === 0) return 'approve';
  return triggered ? 'request_changes' : 'comment';
}

export async function runCi(deps: RunCiDeps): Promise<RunCiResult> {
  const readFile = deps.readFile ?? readFileSync;
  const readDir = deps.readDir ?? readdirSync;
  const writeFile = deps.writeFile ?? writeFileSync;
  const now = deps.now ?? Date.now;
  const fetchImpl = deps.fetchImpl ?? fetch;
  const fetchDiffImpl = deps.fetchDiff ?? fetchPrDiff;
  const log = deps.log ?? (() => {});
  const llm = guardLlm(deps.llm);

  const startedAt = now();
  const identity = resolveIdentity(deps.env, readFile);
  let manifest: AgentManifest | null = null;

  const writeArtifact = (artifact: CiResultArtifact): void => {
    writeFile(deps.resultPath, `${JSON.stringify(artifact, null, 2)}\n`);
  };

  try {
    // 1. Manifest (AC-34: zero or several files fail with the count), then skills, then context.
    manifest = loadManifest(deps.devdigestDir, { readFile, readDir });
    const skills = loadSkillBodies(deps.devdigestDir, manifest.skills, readFile);
    const ctx = resolvePrContext(deps.env, readFile);

    // 2. No key, no model call (AC-89).
    if (!deps.env.OPENROUTER_API_KEY) {
      throw new RunnerError("OPENROUTER_API_KEY is not set in this job's secrets");
    }
    const githubToken = deps.env.GITHUB_TOKEN;
    if (deps.postAs !== 'none' && !githubToken) {
      throw new RunnerError(`GITHUB_TOKEN is required to post as '${deps.postAs}'`);
    }

    // 3. Diff. DevDigest's own files are cut before parsing (AC-33).
    const rawDiff = await fetchDiffImpl(ctx, githubToken ?? '', fetchImpl);
    const strippedDiff = stripIgnoredFiles(rawDiff);
    const droppedIgnored = strippedDiff !== rawDiff;
    const diff = parseUnifiedDiff(strippedDiff);

    // 4. The SAME engine the studio uses; always single-pass in CI (AC-85).
    const start = now();
    const outcome = await reviewPullRequest({
      systemPrompt: manifest.system_prompt,
      model: manifest.model,
      diff,
      llm,
      strategy: 'single-pass',
      skills,
      prDescription: ctx.body,
      task: `Review PR #${ctx.prNumber}: ${ctx.title}`,
    });
    const durationMs = now() - start;

    // 5. Deterministic verdict, gate and event.
    const findings = outcome.review.findings;
    const rawPayload = toReviewPayload(outcome.review, {
      failOn: manifest.ci_fail_on,
      diff,
      title: manifest.name,
    });
    const blockers = countBlockers(findings, manifest.ci_fail_on);
    const triggered = gateTriggered(findings, manifest.ci_fail_on);
    // Never APPROVE from CI (AC-81); the body still says "Approved".
    const payload: GitHubReviewPayload = {
      ...rawPayload,
      event: rawPayload.event === 'APPROVE' ? 'COMMENT' : rawPayload.event,
      body: droppedIgnored ? `${rawPayload.body}\n\n> ${IGNORED_FILES_NOTICE}` : rawPayload.body,
    };

    // 6. Artifact before posting, so a post failure never loses the result.
    const succeededInput = {
      identity: { ...identity, prNumber: identity.prNumber ?? ctx.prNumber },
      manifest: {
        name: manifest.name,
        slug: manifest.slug,
        version: manifest.version,
        provider: manifest.provider,
        model: manifest.model,
      },
      findings,
      verdict: verdictOf(findings.length, triggered),
      score: Number.isFinite(outcome.review.score) ? Math.round(outcome.review.score) : null,
      blockers,
      gateTriggered: triggered,
      tokensIn: outcome.tokensIn,
      tokensOut: outcome.tokensOut,
      costUsd: outcome.costUsd,
      durationMs,
    };
    let artifact = buildSucceededArtifact(succeededInput);
    writeArtifact(artifact);

    // 7. Post per `post_as`. A failure here keeps `succeeded` and records `post_error` (AC-82).
    try {
      if (deps.postAs === 'github_review') {
        await postGithubReview(ctx, githubToken as string, payload, fetchImpl);
      } else if (deps.postAs === 'pr_comment') {
        await postPrComment(ctx, githubToken as string, payload.body, fetchImpl);
      }
    } catch (postErr) {
      const postError = redact(postErr instanceof Error ? postErr.message : String(postErr), deps.env);
      log(`post failed: ${postError}`);
      artifact = buildSucceededArtifact({ ...succeededInput, postError });
      writeArtifact(artifact);
    }

    // 8. Exit 1 only when the gate triggered (AC-31).
    return {
      ok: true,
      exitCode: triggered ? 1 : 0,
      artifact,
      posted: { kind: deps.postAs, payload },
      blockers,
      gateTriggered: triggered,
    };
  } catch (err) {
    const error = redact(err instanceof Error ? err.message : String(err), deps.env);
    const artifact = buildFailedArtifact({
      identity,
      manifest,
      error,
      durationMs: now() - startedAt,
    });
    try {
      writeArtifact(artifact);
    } catch (writeErr) {
      log(`could not write the failure artifact: ${redact(String(writeErr), deps.env)}`);
    }
    return { ok: false, exitCode: 1, artifact, posted: null, error };
  }
}
