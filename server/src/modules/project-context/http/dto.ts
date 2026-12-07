import type {
  AgentContext,
  ProjectDocument,
  ProjectDocumentDetail,
  ProjectDocumentList,
  SkillContext,
} from '@devdigest/shared';
import type { AgentContextView } from '../application/agent-context.js';
import type { DocumentListing, ListedDocument } from '../application/list-documents.js';
import type { SkillContextView } from '../application/skill-context.js';

export function toDocumentDto(doc: ListedDocument): ProjectDocument {
  return {
    path: doc.path,
    source: doc.source,
    size_bytes: doc.sizeBytes,
    tokens: doc.tokens,
    used_by: { agents: doc.usedBy.agents, skills: doc.usedBy.skills },
  };
}

export function toListDto(listing: DocumentListing): ProjectDocumentList {
  return {
    repo_id: listing.repoId,
    documents: listing.documents.map(toDocumentDto),
    total_found: listing.totalFound,
    tokens_total: listing.tokensTotal,
  };
}

export function toDetailDto(doc: ListedDocument & { text: string }): ProjectDocumentDetail {
  return { ...toDocumentDto(doc), text: doc.text };
}

export function toAgentContextDto(view: AgentContextView): AgentContext {
  return {
    agent_id: view.agentId,
    repo_id: view.repoId,
    attached: view.attached,
    inherited: view.inherited.map((r) => ({
      path: r.path,
      source: r.source,
      tokens: r.tokens,
      missing: r.missing,
      skill_id: r.skillId,
      skill_name: r.skillName,
    })),
    tokens_total: view.tokensTotal,
  };
}

export function toSkillContextDto(view: SkillContextView): SkillContext {
  return {
    skill_id: view.skillId,
    repo_id: view.repoId,
    attached: view.attached,
    tokens_total: view.tokensTotal,
    serialized: view.serialized,
  };
}
