import {
  mergeAcrossAgents,
  mergeEffective,
  orderAgentsByName,
} from '../domain/effective-documents.js';
import type {
  AgentLookup,
  CloneLocator,
  ContextAttachmentRepository,
  DocumentSource,
  ReadFailure,
  RepoLookup,
} from './ports.js';

export type WorkspaceSkipReason = 'missing' | 'unreadable' | 'too_large' | 'refused';

export interface WorkspaceDocuments {
  /** `not_cloned`: no repository, no clone, or a clone directory that cannot be read. */
  clone: 'ok' | 'not_cloned';
  /** Agent-name order, each path once. */
  documents: { path: string; text: string }[];
  skipped: { path: string; reason: WorkspaceSkipReason }[];
}

const NOT_CLONED: WorkspaceDocuments = { clone: 'not_cloned', documents: [], skipped: [] };

const REASON: Record<ReadFailure, WorkspaceSkipReason> = {
  missing: 'missing',
  unreadable: 'unreadable',
  'too large': 'too_large',
  refused: 'refused',
};

/**
 * Every document attached, for this repository, to an enabled agent or to one of that agent's
 * linked enabled skills (the PR brief's specs). Agents go in name order and the first position of
 * a path wins. Attachments of other repositories and of disabled agents are never looked at.
 * No budget and no token count: the caller fits the text. No model.
 */
export class CollectWorkspaceDocuments {
  constructor(
    private readonly deps: {
      repos: RepoLookup;
      clones: CloneLocator;
      agents: AgentLookup;
      attachments: ContextAttachmentRepository;
      source: DocumentSource;
    },
  ) {}

  async execute(input: { workspaceId: string; repoId: string }): Promise<WorkspaceDocuments> {
    const { workspaceId, repoId } = input;
    const { repos, clones, agents, attachments, source } = this.deps;
    const checkout = await repos.getCheckout(workspaceId, repoId);
    if (!checkout || checkout.clonePath === null) return NOT_CLONED;
    const root = clones.clonePathFor({ owner: checkout.owner, name: checkout.name });
    if ((await source.checkRoot(root)) !== 'ok') return NOT_CLONED;

    const perAgent = [];
    for (const agent of orderAgentsByName(await agents.listEnabled(workspaceId))) {
      const own = await attachments.listForAgent(workspaceId, agent.id, repoId);
      const skills = await agents.promptSkillsFor(workspaceId, agent.id);
      const bySkill = await attachments.listForSkills(
        workspaceId,
        skills.map((s) => s.id),
        repoId,
      );
      perAgent.push(
        mergeEffective(
          own,
          skills.map((s) => ({ skillId: s.id, skillName: s.name, paths: bySkill.get(s.id) ?? [] })),
        ),
      );
    }

    const documents: WorkspaceDocuments['documents'] = [];
    const skipped: WorkspaceDocuments['skipped'] = [];
    for (const { path } of mergeAcrossAgents(perAgent)) {
      const result = await source.read(root, path);
      if (result.ok) documents.push({ path, text: result.text });
      else skipped.push({ path, reason: REASON[result.reason] });
    }
    return { clone: 'ok', documents, skipped };
  }
}
