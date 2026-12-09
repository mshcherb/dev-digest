import { documentNotFound } from '../domain/errors.js';
import { discoverDocuments } from './discover-documents.js';
import type { ListedDocument } from './list-documents.js';
import type {
  CloneLocator,
  ContextUsageReader,
  DocumentSource,
  DocumentTokens,
  RepoLookup,
} from './ports.js';

export class GetProjectDocument {
  constructor(
    private readonly deps: {
      repos: RepoLookup;
      clones: CloneLocator;
      source: DocumentSource;
      tokens: DocumentTokens;
      usage: ContextUsageReader;
    },
  ) {}

  /** The path must be a discovered document; anything else is `not_found`. */
  async execute(input: {
    workspaceId: string;
    repoId: string;
    path: string;
  }): Promise<ListedDocument & { text: string }> {
    const { workspaceId, repoId, path } = input;
    const { root, entries } = await discoverDocuments(this.deps, workspaceId, repoId);
    const entry = entries.find((e) => e.path === path);
    if (!entry) throw documentNotFound();
    const read = await this.deps.source.read(root, path);
    if (!read.ok) throw documentNotFound();
    const [tokens, usage] = await Promise.all([
      this.deps.tokens.count(root, entry),
      this.deps.usage.usage(workspaceId, repoId),
    ]);
    return {
      path: entry.path,
      source: entry.source,
      sizeBytes: entry.sizeBytes,
      tokens,
      usedBy: usage.get(path) ?? { agents: 0, skills: 0 },
      text: read.text,
    };
  }
}
