import { NotFoundError } from '../../../kernel/errors.js';
import { initialState, kindOf, type CaseState, type DiffSource, type FindingDecision } from '../domain/case.js';
import { EVAL_MAX_DIFF_CHARS } from '../domain/constants.js';
import { diffTooLarge, diffUnavailable, findingAgentMissing, findingNotDecided } from '../domain/errors.js';
import { proposeExpectation, proposeName } from '../domain/proposal.js';
import { normalizePath } from '../domain/overlap.js';
import type { CaseKind, Expectation } from '../domain/types.js';
import type { AgentReader, DiffInspector, FindingSource, FindingView, ReviewDiffSource } from './ports.js';

export type PreviewWarning = 'stored_patches' | 'head_changed';

/** Everything a preview shows and a save derives again from the database. */
export interface PreparedCase {
  view: FindingView;
  agent: { id: string; name: string };
  decision: FindingDecision;
  kind: CaseKind;
  state: CaseState;
  name: string;
  expectation: Expectation;
  /** The finding's file section only, exact path. */
  diff: string;
  diffSource: DiffSource;
  warnings: PreviewWarning[];
}

export interface PrepareDeps {
  findings: FindingSource;
  diffs: ReviewDiffSource;
  agents: AgentReader;
  inspector: DiffInspector;
}

/**
 * Preview and create share this. Order: finding in the workspace (404), decided, agent exists,
 * diff and exact section, size, finding lines against the hunks (AC-91 exception). Nothing is stored.
 */
export async function prepareFromFinding(
  deps: PrepareDeps,
  workspaceId: string,
  findingId: string,
): Promise<PreparedCase> {
  const view = await deps.findings.find(workspaceId, findingId);
  if (!view) throw new NotFoundError('Finding not found');

  const { finding, pull } = view;
  const decision: FindingDecision | null = finding.accepted ? 'accepted' : finding.dismissed ? 'dismissed' : null;
  if (decision === null) throw findingNotDecided();

  const agent = view.agentId === null ? null : await deps.agents.find(workspaceId, view.agentId);
  if (!agent) throw findingAgentMissing();

  const source = await deps.diffs.diffForPull(workspaceId, pull.id);
  const section = source ? deps.inspector.sectionFor(source.diff, finding.file) : null;
  if (!source || section === null) throw diffUnavailable();
  if (section.length > EVAL_MAX_DIFF_CHARS) throw diffTooLarge(EVAL_MAX_DIFF_CHARS);

  const wanted = normalizePath(finding.file);
  const fileLines = deps.inspector.files(section).find((f) => normalizePath(f.path) === wanted)?.lines ?? new Set<number>();
  const expectation = proposeExpectation(finding, fileLines);

  const warnings: PreviewWarning[] = [];
  if (source.source === 'stored_patches') warnings.push('stored_patches');
  // The stored patches can lag behind the head; without a reviewed commit there is nothing to compare.
  if (pull.lastReviewedSha !== null && pull.headSha !== pull.lastReviewedSha) warnings.push('head_changed');

  const kind = kindOf(decision);
  return {
    view,
    agent,
    decision,
    kind,
    state: initialState(kind),
    name: proposeName(finding),
    expectation,
    diff: section,
    diffSource: source.source,
    warnings,
  };
}
