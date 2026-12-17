import { NotFoundError } from '../../../kernel/errors.js';
import type { Clock } from '../../../kernel/ports.js';
import type { EvalCase } from '../domain/case.js';
import { validateExpectations } from '../domain/expectations.js';
import { caseContentHash } from '../domain/versions.js';
import type { Expectation } from '../domain/types.js';
import { assertExpectationCount } from './case-from-finding.js';
import type { DiffInspector, EvalCaseRepository, FindingSource, Hasher, PrCaseLink } from './ports.js';

const caseNotFound = () => new NotFoundError('Eval case not found');

/** Finding id → case id for the cards of one PR (AC-13). */
export class ListPrCases {
  constructor(private readonly deps: { findings: FindingSource; cases: EvalCaseRepository }) {}

  async execute(workspaceId: string, prId: string): Promise<{ cases: PrCaseLink[] }> {
    const ref = await this.deps.findings.pullRef(workspaceId, prId);
    if (!ref) throw new NotFoundError('Pull request not found');
    return { cases: await this.deps.cases.listByPull(workspaceId, ref.repoFullName, ref.number) };
  }
}

export class GetCase {
  constructor(private readonly deps: { cases: EvalCaseRepository }) {}

  async execute(workspaceId: string, caseId: string): Promise<EvalCase> {
    const c = await this.deps.cases.get(workspaceId, caseId);
    if (!c) throw caseNotFound();
    return c;
  }
}

export interface CaseEdit {
  name?: string;
  /** `null` clears the note; absent keeps it. */
  note?: string | null;
  expectations?: Expectation[];
}

export class UpdateCase {
  constructor(
    private readonly deps: { cases: EvalCaseRepository; inspector: DiffInspector; hasher: Hasher; clock: Clock },
  ) {}

  /** Kind and state stay. New expectations are checked against the frozen diff and change the content hash. */
  async execute(workspaceId: string, caseId: string, edit: CaseEdit): Promise<EvalCase> {
    const current = await this.deps.cases.get(workspaceId, caseId);
    if (!current) throw caseNotFound();

    const expectations = edit.expectations ?? current.expectations;
    if (edit.expectations) {
      assertExpectationCount(edit.expectations);
      validateExpectations(edit.expectations, this.deps.inspector.files(current.diff));
    }
    const contentHash = caseContentHash(
      {
        kind: current.kind,
        input: {
          diff: current.diff,
          prNumber: current.prNumber,
          prTitle: current.prTitle,
          prAuthor: current.prAuthor,
          prBody: current.prBody,
        },
        expectations,
      },
      (text) => this.deps.hasher.sha256(text),
    );
    const updated = await this.deps.cases.update(workspaceId, caseId, {
      name: edit.name === undefined ? current.name : edit.name.trim(),
      note: edit.note === undefined ? current.note : edit.note,
      expectations,
      contentHash,
      updatedAt: this.deps.clock.now(),
    });
    if (!updated) throw caseNotFound();
    return updated;
  }
}

export class ConfirmCase {
  constructor(private readonly deps: { cases: EvalCaseRepository; clock: Clock }) {}

  async execute(workspaceId: string, caseId: string): Promise<EvalCase> {
    const c = await this.deps.cases.setState(workspaceId, caseId, 'confirmed', this.deps.clock.now());
    if (!c) throw caseNotFound();
    return c;
  }
}

export class DeleteCase {
  constructor(private readonly deps: { cases: EvalCaseRepository }) {}

  /** Runs and their results stay (AC-21). */
  async execute(workspaceId: string, caseId: string): Promise<void> {
    if (!(await this.deps.cases.delete(workspaceId, caseId))) throw caseNotFound();
  }
}
