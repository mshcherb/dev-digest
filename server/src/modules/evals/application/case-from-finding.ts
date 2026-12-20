import { ValidationError } from '../../../kernel/errors.js';
import type { Clock } from '../../../kernel/ports.js';
import type { EvalCase } from '../domain/case.js';
import { EVAL_MAX_EXPECTATIONS, EVAL_MIN_EXPECTATIONS } from '../domain/constants.js';
import { caseExists } from '../domain/errors.js';
import { validateExpectations } from '../domain/expectations.js';
import { caseContentHash } from '../domain/versions.js';
import type { Expectation } from '../domain/types.js';
import type { PreparedCase, PrepareDeps, PreviewWarning } from './prepare-from-finding.js';
import { prepareFromFinding } from './prepare-from-finding.js';
import type { EvalCaseRepository, Hasher } from './ports.js';

export interface CasePreview {
  findingId: string;
  agent: { id: string; name: string };
  name: string;
  kind: PreparedCase['kind'];
  state: PreparedCase['state'];
  expectation: Expectation;
  pr: { number: number; title: string; author: string; body: string | null };
  diff: string;
  diffSource: PreparedCase['diffSource'];
  warnings: PreviewWarning[];
}

/** The proposed case, its diff excerpt and warnings (AC-03). Stores nothing. */
export class PreviewCaseFromFinding {
  constructor(private readonly deps: PrepareDeps) {}

  async execute(workspaceId: string, findingId: string): Promise<CasePreview> {
    const p = await prepareFromFinding(this.deps, workspaceId, findingId);
    const { pull } = p.view;
    return {
      findingId,
      agent: p.agent,
      name: p.name,
      kind: p.kind,
      state: p.state,
      expectation: p.expectation,
      pr: { number: pull.number, title: pull.title, author: pull.author, body: pull.body },
      diff: p.diff,
      diffSource: p.diffSource,
      warnings: p.warnings,
    };
  }
}

/** The 1 to 10 expectations of a case (AC-18). The details carry the limits only. */
export function assertExpectationCount(expectations: readonly Expectation[]): void {
  if (expectations.length < EVAL_MIN_EXPECTATIONS || expectations.length > EVAL_MAX_EXPECTATIONS) {
    throw new ValidationError('An eval case needs between 1 and 10 expectations.', {
      min: EVAL_MIN_EXPECTATIONS,
      max: EVAL_MAX_EXPECTATIONS,
    });
  }
}

export interface CreateCaseDeps extends PrepareDeps {
  cases: EvalCaseRepository;
  hasher: Hasher;
  clock: Clock;
}

export class CreateCaseFromFinding {
  constructor(private readonly deps: CreateCaseDeps) {}

  /** Kind, state, diff and provenance come from the database again; the client sends only name and expectations. */
  async execute(
    workspaceId: string,
    findingId: string,
    input: { name: string; expectations: Expectation[] },
  ): Promise<EvalCase> {
    const p = await prepareFromFinding(this.deps, workspaceId, findingId);

    const existing = await this.deps.cases.findBySourceFinding(workspaceId, findingId);
    if (existing) throw caseExists(existing.id);

    assertExpectationCount(input.expectations);
    validateExpectations(input.expectations, this.deps.inspector.files(p.diff));

    const { pull } = p.view;
    const now = this.deps.clock.now();
    const contentHash = caseContentHash(
      {
        kind: p.kind,
        input: { diff: p.diff, prNumber: pull.number, prTitle: pull.title, prAuthor: pull.author, prBody: pull.body },
        expectations: input.expectations,
      },
      (text) => this.deps.hasher.sha256(text),
    );
    // A parallel save that wins the unique index surfaces from `insert` as `eval_case_exists`.
    return this.deps.cases.insert(workspaceId, {
      agentId: p.agent.id,
      name: input.name.trim(),
      kind: p.kind,
      state: p.state,
      note: null,
      prNumber: pull.number,
      prTitle: pull.title,
      prAuthor: pull.author,
      prBody: pull.body,
      diff: p.diff,
      expectations: input.expectations,
      provenance: {
        findingId,
        repo: p.view.repoFullName,
        prNumber: pull.number,
        headSha: pull.headSha,
        decision: p.decision,
        diffSource: p.diffSource,
      },
      contentHash,
      createdAt: now,
      updatedAt: now,
    });
  }
}
