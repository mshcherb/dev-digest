/**
 * App composition root for modules. The only file (besides module `index.ts`
 * files) that imports other modules' `index.ts`.
 *
 * Builds every module from the adapter/runtime `Container`, passes facades as
 * other modules' ports, and exposes:
 *   - `modules`: the facades, decorated on Fastify as `app.modules`;
 *   - `routes`: route plugins in registration order;
 *   - `registerJobs()`: every JobRunner handler, called once before routes.
 */
import type { FastifyPluginAsync } from 'fastify';
import type { Container } from './platform/container.js';
import type { Clock, Logger } from './kernel/ports.js';
import { createConventionsModule } from './modules/conventions/index.js';
import { createBlastModule } from './modules/blast/index.js';
import { createBriefModule, type Timer } from './modules/brief/index.js';
import { createProjectContextModule } from './modules/project-context/index.js';
import { createIntentModule } from './modules/intent/index.js';
import { createSettingsModule } from './modules/settings/index.js';
import { createSkillsModule } from './modules/skills/index.js';
import { createReposModule } from './modules/repos/index.js';
import { createPullsModule } from './modules/pulls/index.js';
import { createPollingModule } from './modules/polling/index.js';
import { createWorkspaceModule } from './modules/workspace/index.js';
import { createAgentsModule, type AgentsFacade } from './modules/agents/index.js';
import { createReviewsModule, type ReviewsFacade } from './modules/reviews/index.js';
import { createRepoIntelModule, type RepoIntel } from './modules/repo-intel/index.js';
import { createCiModule } from './modules/ci/index.js';
import { createEvalsModule, type EvalsFacade, type Timer as EvalsTimer } from './modules/evals/index.js';

/** Module-level test doubles (adapter doubles live in `ContainerOverrides`). */
export interface ModuleOverrides {
  /** Replaces the repo-intel read facade (reviews, blast + `/index-state`); jobs stay real. */
  repoIntel?: RepoIntel;
  /** Brief module doubles: the model transport, its timers and its logger. */
  brief?: { fetch?: typeof fetch; timer?: Timer; logger?: Logger };
  /** Evals module doubles: the model transport, its timers, the clock and the logger. */
  evals?: { fetch?: typeof fetch; timer?: EvalsTimer; clock?: Clock; logger?: Logger };
  /** CI module doubles: the directory of the runner build, the clock and the logger. */
  ci?: { runnerDir?: string; clock?: Clock; logger?: Logger };
}

/** Facades of modules that other modules or the app consume. */
export interface AppModules {
  agents: AgentsFacade;
  reviews: ReviewsFacade;
  repoIntel: RepoIntel;
  evals: EvalsFacade;
}

export interface ComposedApp {
  modules: AppModules;
  routes: FastifyPluginAsync[];
  registerJobs(): void;
}

export function composeModules(
  container: Container,
  logger: Logger,
  overrides: ModuleOverrides = {},
): ComposedApp {
  const settings = createSettingsModule({ container });
  const skills = createSkillsModule({ db: container.db, tokenizer: container.tokenizer });
  const agents = createAgentsModule({ db: container.db, skills: skills.facade });
  const repos = createReposModule({ container });
  const repoIntel = createRepoIntelModule({
    container,
    repos: repos.facade,
    ...(overrides.repoIntel ? { override: overrides.repoIntel } : {}),
  });
  const conventions = createConventionsModule({
    db: container.db,
    repos: repos.facade,
    samples: repoIntel.facade,
    clone: container.git,
    models: settings.facade,
    skills: skills.facade,
    llm: (provider) => container.llm(provider),
    logger,
  });
  const intent = createIntentModule({
    db: container.db,
    models: settings.facade,
    github: () => container.github(),
    llm: (provider) => container.llm(provider),
    logger,
  });
  const blast = createBlastModule({
    db: container.db,
    repoIntel: repoIntel.facade,
    github: () => container.github(),
    logger,
  });
  const projectContext = createProjectContextModule({
    db: container.db,
    repos: repos.facade,
    agents: agents.facade,
    skills: skills.facade,
    clones: container.git,
    tokenizer: container.tokenizer,
  });
  const reviews = createReviewsModule({
    runtime: container,
    agents: agents.facade,
    repoIntel: repoIntel.facade,
    tokenizer: container.tokenizer,
    intent: intent.facade,
    projectContext: projectContext.facade,
  });
  const brief = createBriefModule({
    db: container.db,
    intent: intent.facade,
    blast: blast.facade,
    reviews: reviews.facade,
    projectContext: projectContext.facade,
    models: settings.facade,
    github: () => container.github(),
    secrets: container.secrets,
    tokenizer: container.tokenizer,
    estimateCost: (model, tokensIn, tokensOut) =>
      container.priceBook.estimate(model, tokensIn, tokensOut),
    logger: overrides.brief?.logger ?? logger,
    ...(overrides.brief?.fetch ? { fetch: overrides.brief.fetch } : {}),
    ...(overrides.brief?.timer ? { timer: overrides.brief.timer } : {}),
  });
  const evals = createEvalsModule({
    db: container.db,
    secrets: container.secrets,
    // Other modules are reached through their facades only; `decidedFinding` is the finding lookup.
    reviews: {
      find: (workspaceId, findingId) => reviews.facade.decidedFinding(workspaceId, findingId),
      pullRef: (workspaceId, prId) => reviews.facade.pullRef(workspaceId, prId),
      diffForPull: (workspaceId, prId) => reviews.facade.diffForPull(workspaceId, prId),
      promptFormat: reviews.facade.promptFormat,
    },
    agents: agents.facade,
    estimateCost: (model, tokensIn, tokensOut) => container.priceBook.estimate(model, tokensIn, tokensOut),
    logger: overrides.evals?.logger ?? logger,
    ...(overrides.evals?.fetch ? { fetch: overrides.evals.fetch } : {}),
    ...(overrides.evals?.timer ? { timer: overrides.evals.timer } : {}),
    ...(overrides.evals?.clock ? { clock: overrides.evals.clock } : {}),
  });
  const ci = createCiModule({
    db: container.db,
    agents: agents.facade,
    repos: repos.facade,
    github: () => container.github(),
    logger: overrides.ci?.logger ?? logger,
    ...(overrides.ci?.runnerDir ? { runnerDir: overrides.ci.runnerDir } : {}),
    ...(overrides.ci?.clock ? { clock: overrides.ci.clock } : {}),
  });

  return {
    modules: {
      agents: agents.facade,
      reviews: reviews.facade,
      repoIntel: repoIntel.facade,
      evals: evals.facade,
    },
    // Same order as the former `modules/index.ts` registry.
    routes: [
      settings.routes,
      repos.routes,
      createPullsModule({ db: container.db }).routes,
      createPollingModule().routes,
      createWorkspaceModule().routes,
      agents.routes,
      skills.routes,
      projectContext.routes,
      reviews.routes,
      intent.routes,
      repoIntel.routes,
      blast.routes,
      brief.routes,
      conventions.routes,
      evals.routes,
      ci.routes,
    ],
    registerJobs() {
      repos.registerJobs(); // clone
      repoIntel.registerJobs(); // repo-intel-index / -refresh / -resync
    },
  };
}
