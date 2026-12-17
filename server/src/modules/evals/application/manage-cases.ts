import { NotFoundError } from '../../../kernel/errors.js';
import type { Clock } from '../../../kernel/ports.js';
import type { EvalCase } from '../domain/case.js';
import { validateExpectations } from '../domain/expectations.js';
import { caseContentHash } from '../domain/versions.js';
import type { Expectation } from '../domain/types.js';
import { assertExpectationCount } from './case-from-finding.js';
import { readPastedDiff } from './manual-case.js';
import type { DiffInspector, EvalCaseChange, EvalCaseRepository, FindingSource, Hasher, PrCaseLink } from './ports.js';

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
  /** A pasted diff: normalised and checked like a new manual case (AC-82). */
  diff?: string;
  prTitle?: string;
  /** `null` clears the body; absent keeps it. */
  prBody?: string | null;
}

export class UpdateCase {
  constructor(
    private readonly deps: { cases: EvalCaseRepository; inspector: DiffInspector; hasher: Hasher; clock: Clock },
  ) {}

  /**
   * Kind and state stay. New expectations are checked against the frozen diff and change the content hash.
   * A new diff replaces the frozen one and then ALL expectations, the old ones too, are checked against it (AC-83).
   */
  async execute(workspaceId: string, caseId: string, edit: CaseEdit): Promise<EvalCase> {
    // The whole change is worked out from the case as the repository holds it under its lock (AC-18).
    const updated = await this.deps.cases.edit(workspaceId, caseId, (current) => this.plan(current, edit));
    if (!updated) throw caseNotFound();
    return updated;
  }

  private plan(current: EvalCase, edit: CaseEdit): EvalCaseChange {
    const expectations = edit.expectations ?? current.expectations;
    if (edit.expectations) assertExpectationCount(edit.expectations);
    let diff = current.diff;
    if (edit.diff !== undefined) {
      const read = readPastedDiff(this.deps.inspector, edit.diff);
      diff = read.diff;
      validateExpectations(expectations, read.files);
    } else if (edit.expectations) {
      validateExpectations(edit.expectations, this.deps.inspector.files(current.diff));
    }
    const prTitle = edit.prTitle === undefined ? current.prTitle : edit.prTitle;
    const prBody = edit.prBody === undefined ? current.prBody : edit.prBody;
    const contentHash = caseContentHash(
      {
        kind: current.kind,
        input: {
          diff,
          prNumber: current.prNumber,
          prTitle,
          prAuthor: current.prAuthor,
          prBody,
        },
        expectations,
      },
      (text) => this.deps.hasher.sha256(text),
    );
    return {
      name: edit.name === undefined ? current.name : edit.name.trim(),
      note: edit.note === undefined ? current.note : edit.note,
      expectations,
      diff,
      prTitle,
      prBody,
      contentHash,
      updatedAt: this.deps.clock.now(),
    };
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
