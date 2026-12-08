import type { FastifyInstance, FastifyPluginAsync } from 'fastify';
import type { GitHubClient, SecretsProvider } from '@devdigest/shared';
import type { Db } from '../../db/client.js';
import type { Clock, Logger } from '../../kernel/ports.js';
import { GeneratePrBrief } from './application/generate-pr-brief.js';
import { GetPrBrief } from './application/get-pr-brief.js';
import type {
  BlastReader,
  FeatureModels,
  PathRoles,
  StoredIntentReader,
  Timer,
  TokenCounter,
  WorkspaceSpecs,
} from './application/ports.js';
import briefRoutes from './http/routes.js';
import { DrizzlePrBriefRepository } from './infrastructure/drizzle-pr-brief.repository.js';
import { DrizzlePullSnapshotReader } from './infrastructure/drizzle-pull-snapshot.reader.js';
import { GithubLinkedIssueSource } from './infrastructure/github-linked-issue.source.js';
import { InMemoryGenerationLocks } from './infrastructure/in-memory-generation-locks.js';
import { ReviewerCoreUntrustedWrapper } from './infrastructure/reviewer-core-untrusted.wrapper.js';
import { SdkBriefModelGateway } from './infrastructure/sdk-brief-model.gateway.js';
import { SetTimeoutTimer } from './infrastructure/set-timeout.timer.js';
import { Sha256Hasher } from './infrastructure/sha256.hasher.js';

export type { Timer };

export interface BriefModule {
  routes: FastifyPluginAsync;
}

export function createBriefModule(deps: {
  db: Db;
  intent: StoredIntentReader;
  blast: BlastReader;
  reviews: PathRoles;
  projectContext: WorkspaceSpecs;
  models: FeatureModels;
  github: () => Promise<GitHubClient>;
  secrets: SecretsProvider;
  tokenizer: TokenCounter;
  estimateCost: (model: string, tokensIn: number, tokensOut: number) => number | null;
  logger: Logger;
  /** Test doubles: the model transport, the timers and the clock. */
  fetch?: typeof fetch;
  timer?: Timer;
  clock?: Clock;
}): BriefModule {
  const timer = deps.timer ?? new SetTimeoutTimer();
  const hasher = new Sha256Hasher();
  const pulls = new DrizzlePullSnapshotReader(deps.db);
  const briefs = new DrizzlePrBriefRepository(deps.db);

  const useCases = {
    get: new GetPrBrief({ pulls, briefs, hasher, logger: deps.logger }),
    generate: new GeneratePrBrief({
      pulls,
      briefs,
      intent: deps.intent,
      blast: deps.blast,
      roles: deps.reviews,
      specs: deps.projectContext,
      issues: new GithubLinkedIssueSource({ github: deps.github, timer }),
      models: deps.models,
      model: new SdkBriefModelGateway({
        secrets: deps.secrets,
        fetch: deps.fetch ?? fetch,
        timer,
        estimateCost: deps.estimateCost,
      }),
      locks: new InMemoryGenerationLocks(),
      hasher,
      wrapper: new ReviewerCoreUntrustedWrapper(),
      tokens: deps.tokenizer,
      clock: deps.clock ?? { now: () => new Date() },
      logger: deps.logger,
    }),
  };

  return { routes: async (app: FastifyInstance) => briefRoutes(app, useCases) };
}
