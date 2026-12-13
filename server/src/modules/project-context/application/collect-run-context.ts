import { RUN_BUDGET_TOKENS } from '../domain/constants.js';
import { mergeEffective } from '../domain/effective-documents.js';
import { selectWithinBudget } from '../domain/run-budget.js';
import type {
  AgentLookup,
  CloneLocator,
  ContextAttachmentRepository,
  DocumentSource,
  RepoLookup,
  TokenCounter,
} from './ports.js';

export type RunSkipReason = 'missing' | 'unreadable' | 'too large' | 'refused' | 'over budget';

export interface RunContext {
  /** In injection order. */
  documents: { path: string; text: string; tokens: number }[];
  skipped: { path: string; reason: RunSkipReason }[];
  /** Over the injected documents. */
  tokens: number;
  /** Effective documents before reading (summary log line). */
  effectiveCount: number;
}

const EMPTY: RunContext = { documents: [], skipped: [], tokens: 0, effectiveCount: 0 };

/**
 * Documents of one run: the agent's own attachments of this repository, then
 * those of its linked and enabled skills, each path once. Attachments of other
 * repositories are never looked at (AC-29). Tokens are counted on the exact
 * text that was read, never from the listing cache. No model is involved.
 */
export class CollectRunContext {
  constructor(
    private readonly deps: {
      repos: RepoLookup;
      clones: CloneLocator;
      agents: AgentLookup;
      attachments: ContextAttachmentRepository;
      source: DocumentSource;
      tokens: TokenCounter;
    },
  ) {}

  async execute(input: {
    workspaceId: string;
    agentId: string;
    repoId: string;
  }): Promise<RunContext> {
    const { workspaceId, agentId, repoId } = input;
    const checkout = await this.deps.repos.getCheckout(workspaceId, repoId);
    if (!checkout) return EMPTY;
    const own = await this.deps.attachments.listForAgent(workspaceId, agentId, repoId);
    const skills = await this.deps.agents.promptSkillsFor(workspaceId, agentId);
    const bySkill = await this.deps.attachments.listForSkills(
      workspaceId,
      skills.map((s) => s.id),
      repoId,
    );
    const effective = mergeEffective(
      own,
      skills.map((s) => ({ skillId: s.id, skillName: s.name, paths: bySkill.get(s.id) ?? [] })),
    );
    if (effective.length === 0) return EMPTY;

    const root =
      checkout.clonePath === null
        ? null
        : this.deps.clones.clonePathFor({ owner: checkout.owner, name: checkout.name });
    const rootOk = root !== null && (await this.deps.source.checkRoot(root)) === 'ok';

    const skipped: RunContext['skipped'] = [];
    const read: { path: string; text: string; tokens: number }[] = [];
    for (const { path } of effective) {
      if (root === null || !rootOk) {
        skipped.push({ path, reason: 'unreadable' });
        continue;
      }
      const result = await this.deps.source.read(root, path);
      if (!result.ok) {
        skipped.push({ path, reason: result.reason });
        continue;
      }
      read.push({ path, text: result.text, tokens: this.deps.tokens.count(result.text) });
    }
    const picked = selectWithinBudget(read, RUN_BUDGET_TOKENS);
    for (const doc of picked.overBudget) skipped.push({ path: doc.path, reason: 'over budget' });
    return {
      documents: picked.selected,
      skipped,
      tokens: picked.tokens,
      effectiveCount: effective.length,
    };
  }
}
