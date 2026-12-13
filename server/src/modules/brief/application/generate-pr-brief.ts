import { NotFoundError } from '../../../kernel/errors.js';
import type {
  BriefMeta,
  MissingInput,
  PullSnapshot,
  SectionCut,
  SectionName,
  StoredBrief,
} from '../domain/brief.js';
import { CALL_DEADLINE_MS, OUTPUT_MAX_TOKENS } from '../domain/constants.js';
import {
  briefGenerationFailed,
  briefInProgress,
  noChangedFiles,
  type BriefFailureCause,
} from '../domain/errors.js';
import { filesFingerprint } from '../domain/fingerprint.js';
import { hunkNewRanges } from '../domain/hunks.js';
import { fitInput, type BriefInputs } from '../domain/fit-input.js';
import { blastGroundingOf, groundAnswer, toBriefRisks } from '../domain/grounding.js';
import { firstIssueNumber } from '../domain/linked-issue.js';
import {
  blastPartial,
  blastUnavailable,
  descriptionEmpty,
  intentNotAvailable,
  intentOutdated,
  linkedIssueNotReferenced,
  linkedIssueUnavailable,
  sectionCut,
  specDocumentSkipped,
  specsNoneAttached,
  specsNotCloned,
} from '../domain/missing.js';
import type { BlastInput, IntentInput, IssueInput } from '../domain/prompt.js';
import type {
  BlastReader,
  BriefModel,
  BriefRepository,
  CallFailureDetail,
  Clock,
  FeatureModels,
  GenerationLocks,
  Hasher,
  LinkedIssueSource,
  Logger,
  ModelChoice,
  PathRoles,
  PullSnapshotReader,
  StoredIntentReader,
  TokenCounter,
  UntrustedWrapper,
  WorkspaceSpecs,
} from './ports.js';

export interface GeneratePrBriefResult {
  brief: StoredBrief;
  stale: false;
}

type Outcome = 'ok' | BriefFailureCause | 'config_error' | 'error';

interface Facts {
  provider?: string;
  model?: string;
  tokensIn: number;
  tokensOut: number;
  costUsd: number | null;
  attempts: number;
  sectionTokens?: Record<SectionName, number>;
  cuts: SectionCut[];
  dropped: { risks: number; reviewFocus: number };
  detail?: CallFailureDetail;
}

interface Collected {
  inputs: BriefInputs;
  blast: BlastInput | null;
}

/**
 * Builds the brief of a PR with exactly one model call: reads every input
 * (a missing one is recorded, never thrown), fits the input, calls the model,
 * grounds the answer in the PR's files and stores it as the only brief.
 */
export class GeneratePrBrief {
  constructor(
    private readonly deps: {
      pulls: PullSnapshotReader;
      briefs: BriefRepository;
      intent: StoredIntentReader;
      blast: BlastReader;
      roles: PathRoles;
      specs: WorkspaceSpecs;
      issues: LinkedIssueSource;
      models: FeatureModels;
      model: BriefModel;
      locks: GenerationLocks;
      hasher: Hasher;
      wrapper: UntrustedWrapper;
      tokens: TokenCounter;
      clock: Clock;
      logger: Logger;
    },
  ) {}

  async execute(input: { workspaceId: string; prId: string }): Promise<GeneratePrBriefResult> {
    const { workspaceId, prId } = input;
    const { pulls, locks } = this.deps;
    const snapshot = await pulls.load(workspaceId, prId);
    if (!snapshot) throw new NotFoundError('Pull request not found');
    if (snapshot.files.length === 0) throw noChangedFiles();
    const release = locks.tryAcquire(prId);
    if (!release) throw briefInProgress();

    // From here on exactly one `brief:` log line, whatever the outcome.
    const facts: Facts = {
      tokensIn: 0,
      tokensOut: 0,
      costUsd: null,
      attempts: 0,
      cuts: [],
      dropped: { risks: 0, reviewFocus: 0 },
    };
    let outcome: Outcome = 'error';
    try {
      const result = await this.run(workspaceId, prId, snapshot, facts);
      outcome = 'ok';
      return result;
    } catch (err) {
      outcome = outcomeOf(err);
      throw err;
    } finally {
      release();
      this.log(prId, outcome, facts);
    }
  }

  private async run(
    workspaceId: string,
    prId: string,
    snapshot: PullSnapshot,
    facts: Facts,
  ): Promise<GeneratePrBriefResult> {
    const { models, model, briefs, hasher, clock } = this.deps;
    const choice: ModelChoice = await models.resolveFeatureModel(workspaceId, 'risk_brief');
    facts.provider = choice.provider;
    facts.model = choice.model;
    await model.ensureConfigured(choice.provider);

    const collected = await this.collect(workspaceId, prId, snapshot);
    const fitted = fitInput(collected.inputs, {
      count: (text) => this.deps.tokens.count(text),
      wrap: (label, text) => this.deps.wrapper.wrap(label, text),
    });
    facts.sectionTokens = fitted.sectionTokens;
    facts.cuts = fitted.cuts;

    const result = await model.generate({
      ...choice,
      system: fitted.system,
      user: fitted.user,
      maxTokens: OUTPUT_MAX_TOKENS,
      deadlineMs: CALL_DEADLINE_MS,
    });
    facts.tokensIn = result.tokensIn;
    facts.tokensOut = result.tokensOut;
    facts.costUsd = result.costUsd;
    facts.attempts = result.attempts;
    if (!result.ok) {
      if (result.detail) facts.detail = result.detail;
      throw briefGenerationFailed(result.cause);
    }

    const blast = collected.blast;
    const grounded = groundAnswer(result.answer, {
      prFiles: snapshot.files,
      blast: blastGroundingOf(blast?.changedFiles ?? [], blast?.callers ?? []),
    });
    facts.dropped = grounded.dropped;

    const meta: BriefMeta = {
      headSha: snapshot.headSha,
      filesFingerprint: filesFingerprint(snapshot.files, (t) => hasher.sha256(t)),
      generatedAt: clock.now().toISOString(),
      provider: choice.provider,
      model: choice.model,
      tokensIn: result.tokensIn,
      tokensOut: result.tokensOut,
      costUsd: result.costUsd,
      attempts: result.attempts,
      missingInputs: [
        ...collected.inputs.missing,
        ...fitted.cuts.map((c) => sectionCut(c.section, c.stage)),
      ],
      dropped: grounded.dropped,
    };
    const brief: StoredBrief = {
      summary: result.answer.summary,
      risks: toBriefRisks(grounded.risks),
      reviewFocus: grounded.reviewFocus,
      meta,
    };
    await briefs.upsert(workspaceId, prId, brief);
    return { brief, stale: false };
  }

  /** Every input of the prompt; each failure is recorded as a missing input. */
  private async collect(
    workspaceId: string,
    prId: string,
    snapshot: PullSnapshot,
  ): Promise<Collected> {
    const missing: MissingInput[] = [];
    if (snapshot.body.trim() === '') missing.push(descriptionEmpty());

    const [intent, blast, issue, specs] = await Promise.all([
      this.readIntent(workspaceId, prId, missing),
      this.readBlast(workspaceId, prId, missing),
      this.readIssue(snapshot, missing),
      this.readSpecs(workspaceId, snapshot.repoId, missing),
    ]);
    // The parts finish in any order: sort their entries into the order of the vocabulary table.
    const order = ['description', 'intent', 'blast_radius', 'linked_issue', 'specs'];
    const rank = (m: MissingInput): number => {
      const i = order.indexOf(m.input);
      return i === -1 ? order.length : i;
    };
    const ordered = missing
      .map((m, index) => ({ m, index }))
      .sort((a, b) => rank(a.m) - rank(b.m) || a.index - b.index)
      .map((x) => x.m);

    const roleOf = new Map(
      this.deps.roles.classifyPaths(snapshot.files.map((f) => f.path)).map((r) => [r.path, r.role]),
    );
    const inputs: BriefInputs = {
      prText: { title: snapshot.title, description: snapshot.body },
      issue,
      intent,
      blast,
      files: snapshot.files.map((f) => ({
        path: f.path,
        additions: f.additions,
        deletions: f.deletions,
        role: roleOf.get(f.path) ?? 'core',
        hunkRanges: hunkNewRanges(f.patch),
      })),
      specs,
      missing: ordered,
    };
    return { inputs, blast };
  }

  private async readIntent(
    workspaceId: string,
    prId: string,
    missing: MissingInput[],
  ): Promise<IntentInput | null> {
    let stored: Awaited<ReturnType<StoredIntentReader['readStored']>> = null;
    try {
      stored = await this.deps.intent.readStored(workspaceId, prId);
    } catch {
      stored = null;
    }
    if (!stored) {
      missing.push(intentNotAvailable());
      return null;
    }
    if (stored.stale) missing.push(intentOutdated());
    return { intent: stored.intent, inScope: stored.inScope, outOfScope: stored.outOfScope };
  }

  private async readBlast(
    workspaceId: string,
    prId: string,
    missing: MissingInput[],
  ): Promise<BlastInput | null> {
    let view: Awaited<ReturnType<BlastReader['radiusFor']>>;
    try {
      view = await this.deps.blast.radiusFor(workspaceId, prId);
    } catch {
      missing.push(blastUnavailable('read_failed'));
      return null;
    }
    const callers = view.downstream.flatMap((group) =>
      group.callers.map((c) => ({ file: c.file, line: c.line, rank: group.rank })),
    );
    const input: BlastInput = {
      summary: view.summary,
      changedFiles: view.changedSymbols.map((s) => s.file),
      callers,
    };
    if (!view.degraded) return input;
    const reason = view.reason ?? 'no_data';
    if (view.changedSymbols.length > 0 || callers.length > 0) {
      missing.push(blastPartial(reason));
      return input;
    }
    missing.push(blastUnavailable(reason));
    return null;
  }

  private async readIssue(
    snapshot: PullSnapshot,
    missing: MissingInput[],
  ): Promise<IssueInput | null> {
    const number = firstIssueNumber(snapshot.body);
    if (number === null) {
      missing.push(linkedIssueNotReferenced());
      return null;
    }
    const fetched = await this.deps.issues.fetch(
      { owner: snapshot.owner, name: snapshot.name },
      number,
    );
    if (!fetched.ok) {
      missing.push(linkedIssueUnavailable());
      return null;
    }
    return { title: fetched.title, body: fetched.body };
  }

  private async readSpecs(
    workspaceId: string,
    repoId: string,
    missing: MissingInput[],
  ): Promise<{ path: string; text: string }[]> {
    let found: Awaited<ReturnType<WorkspaceSpecs['collectForWorkspace']>>;
    try {
      found = await this.deps.specs.collectForWorkspace(workspaceId, repoId);
    } catch {
      missing.push(specsNotCloned());
      return [];
    }
    if (found.clone === 'not_cloned') {
      missing.push(specsNotCloned());
      return [];
    }
    if (found.documents.length === 0 && found.skipped.length === 0) missing.push(specsNoneAttached());
    for (const skip of found.skipped) missing.push(specDocumentSkipped(skip.path, skip.reason));
    return found.documents;
  }

  private log(prId: string, outcome: Outcome, facts: Facts): void {
    const fields = {
      prId,
      provider: facts.provider ?? null,
      model: facts.model ?? null,
      tokensIn: facts.tokensIn,
      tokensOut: facts.tokensOut,
      costUsd: facts.costUsd,
      attempts: facts.attempts,
      sectionTokens: facts.sectionTokens ?? null,
      cuts: facts.cuts,
      dropped: facts.dropped,
      outcome,
      ...(facts.detail ?? {}),
    };
    const message = `brief: generation ${outcome}`;
    if (outcome === 'ok') this.deps.logger.info(fields, message);
    else this.deps.logger.warn(fields, message);
  }
}

function outcomeOf(err: unknown): Outcome {
  const code = (err as { code?: unknown } | null)?.code;
  if (code === 'config_error') return 'config_error';
  if (code === 'brief_generation_failed') {
    const cause = (err as { details?: { cause?: unknown } }).details?.cause;
    if (cause === 'timeout' || cause === 'provider_error' || cause === 'invalid_answer') return cause;
  }
  return 'error';
}
