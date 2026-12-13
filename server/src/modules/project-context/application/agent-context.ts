import { NotFoundError } from '../../../kernel/errors.js';
import { invalidAttachments } from '../domain/errors.js';
import { mergeEffective } from '../domain/effective-documents.js';
import type { DocumentSource as SourceLabel } from '../domain/document-path.js';
import { discoverDocuments, type Discovery } from './discover-documents.js';
import type {
  AgentLookup,
  CloneLocator,
  ContextAttachmentRepository,
  DocumentSource,
  DocumentTokens,
  RepoLookup,
} from './ports.js';

export interface AttachedRow {
  path: string;
  source: SourceLabel | null;
  tokens: number | null;
  missing: boolean;
}

export interface InheritedRow extends AttachedRow {
  skillId: string;
  skillName: string;
}

export interface AgentContextView {
  agentId: string;
  repoId: string;
  attached: AttachedRow[];
  inherited: InheritedRow[];
  /** Over the effective, non-missing documents. */
  tokensTotal: number;
}

export interface ContextDeps {
  repos: RepoLookup;
  clones: CloneLocator;
  source: DocumentSource;
  tokens: DocumentTokens;
  attachments: ContextAttachmentRepository;
}

/** Row for one stored path: present rows carry label and tokens, missing ones neither. */
export async function describePath(
  deps: { tokens: DocumentTokens },
  discovery: Discovery,
  path: string,
): Promise<AttachedRow> {
  const entry = discovery.entries.find((e) => e.path === path);
  if (!entry) return { path, source: null, tokens: null, missing: true };
  return {
    path,
    source: entry.source,
    tokens: await deps.tokens.count(discovery.root, entry),
    missing: false,
  };
}

export class GetAgentContext {
  constructor(private readonly deps: ContextDeps & { agents: AgentLookup }) {}

  async execute(input: {
    workspaceId: string;
    agentId: string;
    repoId: string;
  }): Promise<AgentContextView> {
    const { workspaceId, agentId, repoId } = input;
    if (!(await this.deps.agents.getById(workspaceId, agentId))) {
      throw new NotFoundError('Agent not found');
    }
    const discovery = await discoverDocuments(this.deps, workspaceId, repoId);
    const own = await this.deps.attachments.listForAgent(workspaceId, agentId, repoId);
    const skills = await this.deps.agents.promptSkillsFor(workspaceId, agentId);
    const byskill = await this.deps.attachments.listForSkills(
      workspaceId,
      skills.map((s) => s.id),
      repoId,
    );
    const effective = mergeEffective(
      own,
      skills.map((s) => ({ skillId: s.id, skillName: s.name, paths: byskill.get(s.id) ?? [] })),
    );
    const rows = await Promise.all(effective.map((e) => describePath(this.deps, discovery, e.path)));
    const attached: AttachedRow[] = [];
    const inherited: InheritedRow[] = [];
    effective.forEach((e, i) => {
      const row = rows[i]!;
      if (e.origin === null) attached.push(row);
      else inherited.push({ ...row, skillId: e.origin.skillId, skillName: e.origin.skillName });
    });
    return {
      agentId,
      repoId,
      attached,
      inherited,
      tokensTotal: rows.reduce((sum, r) => sum + (r.missing ? 0 : (r.tokens ?? 0)), 0),
    };
  }
}

/**
 * Validates the whole ordered list: no duplicates, every new path discoverable
 * (a path already stored for this owner and repository may stay even when it is
 * missing now). A list without a new path does not need the clone.
 */
export async function validateAttachments(
  deps: { repos: RepoLookup; clones: CloneLocator; source: DocumentSource },
  workspaceId: string,
  repoId: string,
  stored: readonly string[],
  paths: readonly string[],
): Promise<void> {
  const seen = new Set<string>();
  const duplicates = paths.filter((p) => (seen.has(p) ? true : (seen.add(p), false)));
  if (duplicates.length > 0) throw invalidAttachments(duplicates);
  const known = new Set(stored);
  const added = paths.filter((p) => !known.has(p));
  if (added.length === 0) return;
  const { entries } = await discoverDocuments(deps, workspaceId, repoId);
  const found = new Set(entries.map((e) => e.path));
  const refused = added.filter((p) => !found.has(p));
  if (refused.length > 0) throw invalidAttachments(refused);
}

export class SetAgentContext {
  constructor(private readonly deps: ContextDeps & { agents: AgentLookup; get: GetAgentContext }) {}

  async execute(input: {
    workspaceId: string;
    agentId: string;
    repoId: string;
    paths: readonly string[];
  }): Promise<AgentContextView> {
    const { workspaceId, agentId, repoId, paths } = input;
    if (!(await this.deps.agents.getById(workspaceId, agentId))) {
      throw new NotFoundError('Agent not found');
    }
    if (!(await this.deps.repos.getCheckout(workspaceId, repoId))) {
      throw new NotFoundError('Repository not found');
    }
    const stored = await this.deps.attachments.listForAgent(workspaceId, agentId, repoId);
    await validateAttachments(this.deps, workspaceId, repoId, stored, paths);
    const written = await this.deps.attachments.replaceForAgent(workspaceId, agentId, repoId, paths);
    if (!written) throw new NotFoundError('Agent not found');
    return this.deps.get.execute({ workspaceId, agentId, repoId });
  }
}
