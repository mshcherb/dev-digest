import type { ListProjectDocuments, DocumentListing } from './list-documents.js';
import type { CloneLocator, DocumentTokens, RepoLookup } from './ports.js';

/** Rebuilds the list from the clone: no embeddings, no model call (AC-06, AC-24). */
export class RescanProjectDocuments {
  constructor(
    private readonly deps: {
      repos: RepoLookup;
      clones: CloneLocator;
      tokens: DocumentTokens;
      list: ListProjectDocuments;
    },
  ) {}

  async execute(input: { workspaceId: string; repoId: string }): Promise<DocumentListing> {
    const checkout = await this.deps.repos.getCheckout(input.workspaceId, input.repoId);
    if (checkout) {
      this.deps.tokens.forget(
        this.deps.clones.clonePathFor({ owner: checkout.owner, name: checkout.name }),
      );
    }
    return this.deps.list.execute(input);
  }
}
