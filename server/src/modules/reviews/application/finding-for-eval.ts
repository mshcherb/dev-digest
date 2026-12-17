/** The part of a decided finding that evals reads (a read-only view; no rows leave the reviews module). */
export interface DecidedFinding {
  finding: {
    id: string;
    file: string;
    startLine: number;
    endLine: number;
    severity: string;
    category: string;
    title: string;
    kind: string;
    accepted: boolean;
    dismissed: boolean;
  };
  /** The agent that produced the review; null for a review without one (the seed). The agent may be deleted. */
  agentId: string | null;
  pull: {
    id: string;
    number: number;
    title: string;
    author: string;
    body: string | null;
    headSha: string;
    lastReviewedSha: string | null;
  };
  /** `owner/name` of the repository. */
  repoFullName: string;
}

export interface DecidedFindingReader {
  /** The finding with its review, PR and repository, or null when it is not in the workspace. */
  find(workspaceId: string, findingId: string): Promise<DecidedFinding | null>;
}

/** Finding lookup for eval cases (AC-07, AC-90). */
export class FindingForEval {
  constructor(private readonly deps: { reader: DecidedFindingReader }) {}

  execute(workspaceId: string, findingId: string): Promise<DecidedFinding | null> {
    return this.deps.reader.find(workspaceId, findingId);
  }
}
