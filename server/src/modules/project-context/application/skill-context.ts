import { NotFoundError } from '../../../kernel/errors.js';
import { discoverDocuments } from './discover-documents.js';
import {
  describePath,
  validateAttachments,
  type AttachedRow,
  type ContextDeps,
} from './agent-context.js';
import type { ContextSerializer, SkillOwnership } from './ports.js';

export interface SkillContextView {
  skillId: string;
  repoId: string;
  attached: AttachedRow[];
  tokensTotal: number;
  /** The run-time section for the skill's present documents; null when none. */
  serialized: string | null;
}

export class GetSkillContext {
  constructor(
    private readonly deps: ContextDeps & { skills: SkillOwnership; serializer: ContextSerializer },
  ) {}

  async execute(input: {
    workspaceId: string;
    skillId: string;
    repoId: string;
  }): Promise<SkillContextView> {
    const { workspaceId, skillId, repoId } = input;
    await this.deps.skills.assertOwned(workspaceId, [skillId]);
    const discovery = await discoverDocuments(this.deps, workspaceId, repoId);
    const paths = await this.deps.attachments.listForSkill(workspaceId, skillId, repoId);
    const attached = await Promise.all(paths.map((p) => describePath(this.deps, discovery, p)));
    const docs: { path: string; text: string }[] = [];
    for (const row of attached) {
      if (row.missing) continue;
      const read = await this.deps.source.read(discovery.root, row.path);
      if (read.ok) docs.push({ path: row.path, text: read.text });
    }
    return {
      skillId,
      repoId,
      attached,
      tokensTotal: attached.reduce((sum, r) => sum + (r.missing ? 0 : (r.tokens ?? 0)), 0),
      serialized: docs.length > 0 ? this.deps.serializer.serialize(docs) : null,
    };
  }
}

export class SetSkillContext {
  constructor(private readonly deps: ContextDeps & { skills: SkillOwnership; get: GetSkillContext }) {}

  async execute(input: {
    workspaceId: string;
    skillId: string;
    repoId: string;
    paths: readonly string[];
  }): Promise<SkillContextView> {
    const { workspaceId, skillId, repoId, paths } = input;
    await this.deps.skills.assertOwned(workspaceId, [skillId]);
    if (!(await this.deps.repos.getCheckout(workspaceId, repoId))) {
      throw new NotFoundError('Repository not found');
    }
    const stored = await this.deps.attachments.listForSkill(workspaceId, skillId, repoId);
    await validateAttachments(this.deps, workspaceId, repoId, stored, paths);
    const written = await this.deps.attachments.replaceForSkill(workspaceId, skillId, repoId, paths);
    if (!written) throw new NotFoundError('Skill not found');
    return this.deps.get.execute({ workspaceId, skillId, repoId });
  }
}
