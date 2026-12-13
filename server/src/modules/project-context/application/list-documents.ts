import { LIST_LIMIT } from '../domain/constants.js';
import type { DocumentSource as SourceLabel } from '../domain/document-path.js';
import { discoverDocuments } from './discover-documents.js';
import type {
  CloneLocator,
  ContextUsageReader,
  DocumentSource,
  DocumentTokens,
  RepoLookup,
} from './ports.js';

export interface ListedDocument {
  path: string;
  source: SourceLabel;
  sizeBytes: number;
  tokens: number;
  usedBy: { agents: number; skills: number };
}

export interface DocumentListing {
  repoId: string;
  documents: ListedDocument[];
  totalFound: number;
  /** Over the listed documents only. */
  tokensTotal: number;
}

export interface ListDeps {
  repos: RepoLookup;
  clones: CloneLocator;
  source: DocumentSource;
  tokens: DocumentTokens;
  usage: ContextUsageReader;
}

export class ListProjectDocuments {
  constructor(private readonly deps: ListDeps) {}

  async execute(input: { workspaceId: string; repoId: string }): Promise<DocumentListing> {
    const { workspaceId, repoId } = input;
    const { root, entries } = await discoverDocuments(this.deps, workspaceId, repoId);
    const listed = entries.slice(0, LIST_LIMIT);
    const [counts, usage] = await Promise.all([
      Promise.all(listed.map((entry) => this.deps.tokens.count(root, entry))),
      this.deps.usage.usage(workspaceId, repoId),
    ]);
    const documents = listed.map((entry, i): ListedDocument => ({
      path: entry.path,
      source: entry.source,
      sizeBytes: entry.sizeBytes,
      tokens: counts[i]!,
      usedBy: usage.get(entry.path) ?? { agents: 0, skills: 0 },
    }));
    return {
      repoId,
      documents,
      totalFound: entries.length,
      tokensTotal: documents.reduce((sum, d) => sum + d.tokens, 0),
    };
  }
}
