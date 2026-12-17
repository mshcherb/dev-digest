import { NotFoundError, ValidationError } from '../../../kernel/errors.js';
import type { Clock } from '../../../kernel/ports.js';
import { initialState, type EvalCase } from '../domain/case.js';
import { EVAL_MAX_DIFF_CHARS, EVAL_MAX_MANUAL_DIFF_FILES } from '../domain/constants.js';
import { diffTooLarge } from '../domain/errors.js';
import { validateExpectations, type DiffFileLines } from '../domain/expectations.js';
import type { CaseKind, Expectation } from '../domain/types.js';
import { caseContentHash } from '../domain/versions.js';
import { assertExpectationCount } from './case-from-finding.js';
import type { AgentReader, DiffInspector, EvalCaseRepository, Hasher } from './ports.js';

/**
 * A diff pasted by the user, normalised and checked: within the size limit, 1 to 5 files with a hunk (AC-82).
 * Returns the text to store and the files with hunks, for the expectation check. The details carry limits and
 * a reason only, never a diff text.
 */
export function readPastedDiff(
  inspector: DiffInspector,
  raw: string,
): { diff: string; files: DiffFileLines[] } {
  const diff = inspector.normalize(raw);
  if (diff.length > EVAL_MAX_DIFF_CHARS) throw diffTooLarge(EVAL_MAX_DIFF_CHARS);
  // A file without a hunk has an empty line set: it holds nothing an expectation or the model could use.
  const all = inspector.files(diff);
  // A forged hunk header is as unreadable as no hunk (the same answer; the details never echo the text).
  if (all.some((f) => f.malformed)) {
    throw new ValidationError('The diff has no file with a hunk.', { reason: 'no_readable_file' });
  }
  const files = all.filter((f) => f.lines.size > 0);
  if (files.length === 0) {
    throw new ValidationError('The diff has no file with a hunk.', { reason: 'no_readable_file' });
  }
  if (files.length > EVAL_MAX_MANUAL_DIFF_FILES) {
    throw new ValidationError('The diff has too many files for an eval case.', {
      reason: 'too_many_files',
      max: EVAL_MAX_MANUAL_DIFF_FILES,
    });
  }
  return { diff, files };
}

export interface ManualCaseInput {
  name: string;
  kind: CaseKind;
  diff: string;
  prTitle?: string;
  prBody?: string | null;
  expectations: Expectation[];
}

export class CreateManualCase {
  constructor(
    private readonly deps: {
      agents: AgentReader;
      cases: EvalCaseRepository;
      inspector: DiffInspector;
      hasher: Hasher;
      clock: Clock;
    },
  ) {}

  /**
   * Same rules as a case from a finding: a `must_find` case is confirmed at once, a `must_not_flag` case
   * is a draft until the user confirms it. There is no PR, so number and author are null and the title
   * is empty unless given. No provenance.
   */
  async execute(workspaceId: string, agentId: string, input: ManualCaseInput): Promise<EvalCase> {
    if (!(await this.deps.agents.find(workspaceId, agentId))) throw new NotFoundError('Agent not found');

    const { diff, files } = readPastedDiff(this.deps.inspector, input.diff);
    assertExpectationCount(input.expectations);
    validateExpectations(input.expectations, files);

    const prTitle = input.prTitle ?? '';
    const prBody = input.prBody ?? null;
    const now = this.deps.clock.now();
    const contentHash = caseContentHash(
      {
        kind: input.kind,
        input: { diff, prNumber: null, prTitle, prAuthor: null, prBody },
        expectations: input.expectations,
      },
      (text) => this.deps.hasher.sha256(text),
    );
    return this.deps.cases.insert(workspaceId, {
      agentId,
      name: input.name.trim(),
      kind: input.kind,
      state: initialState(input.kind),
      note: null,
      prNumber: null,
      prTitle,
      prAuthor: null,
      prBody,
      diff,
      expectations: input.expectations,
      provenance: null,
      contentHash,
      createdAt: now,
      updatedAt: now,
    });
  }
}
