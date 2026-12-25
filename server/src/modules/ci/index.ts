import { resolve } from 'node:path';
import type { FastifyInstance, FastifyPluginAsync } from 'fastify';
import type { GitHubClient } from '@devdigest/shared';
import type { Db } from '../../db/client.js';
import type { Clock, Logger } from '../../kernel/ports.js';
import { ExportCi } from './application/export-ci.js';
import { GenerateCiFiles } from './application/generate-files.js';
import { GetCiRun } from './application/get-ci-run.js';
import { ListCiRuns } from './application/list-ci-runs.js';
import { ListAgentInstallations, ListRepoInstallations } from './application/list-installations.js';
import { RefreshCiRuns } from './application/refresh-ci-runs.js';
import type { AgentSource, RepoLookup, SkillSource } from './application/ports.js';
import ciRoutes from './http/routes.js';
import { ArtifactZipReader } from './infrastructure/artifact-zip.reader.js';
import { DrizzleCiRunsReadModel } from './infrastructure/drizzle-ci-runs.read-model.js';
import { DrizzleCiRunStore } from './infrastructure/drizzle-ci-run.store.js';
import { DrizzleInstallationRepository } from './infrastructure/drizzle-installation.repository.js';
import { FflateZipWriter } from './infrastructure/fflate-zip.writer.js';
import { FsRunnerBundle } from './infrastructure/fs-runner-bundle.js';
import { GitHubExportGateway } from './infrastructure/github-export.gateway.js';
import { GitHubIngestGateway } from './infrastructure/github-ingest.gateway.js';
import { yamlManifestSerializer, yamlWorkflowValidator } from './infrastructure/manifest-serializer.js';

/** What ci reads from the agents facade (read only). */
export interface CiAgents {
  getById(
    workspaceId: string,
    id: string,
  ): Promise<{
    id: string;
    name: string;
    version: number;
    provider: string;
    model: string;
    systemPrompt: string;
    strategy: string;
    ciFailOn: string;
  } | undefined>;
  promptSkillsFor(workspaceId: string, agentId: string): Promise<{ name: string; body: string }[]>;
}

/** What ci reads from the repos facade (read only). */
export interface CiRepos {
  findByFullName(workspaceId: string, fullName: string): Promise<{ id: string; fullName: string } | null>;
}

export interface CiModule {
  routes: FastifyPluginAsync;
}

/** Where `pnpm build` of agent-runner puts the bundle, seen from `server/`. */
export const DEFAULT_RUNNER_DIR = resolve(process.cwd(), '../agent-runner/dist');

export function createCiModule(deps: {
  db: Db;
  agents: CiAgents;
  repos: CiRepos;
  github: () => Promise<GitHubClient>;
  logger: Logger;
  /** Test double: a fixed clock for the refresh. */
  clock?: Clock;
  /** Test double: a directory with a fake runner build. */
  runnerDir?: string;
}): CiModule {
  const agents: AgentSource = {
    get: async (workspaceId, agentId) => {
      const a = await deps.agents.getById(workspaceId, agentId);
      return a
        ? {
            id: a.id,
            name: a.name,
            version: a.version,
            provider: a.provider,
            model: a.model,
            system_prompt: a.systemPrompt,
            strategy: a.strategy,
            ci_fail_on: a.ciFailOn,
          }
        : null;
    },
  };
  const skills: SkillSource = {
    promptSkills: async (workspaceId, agentId) =>
      (await deps.agents.promptSkillsFor(workspaceId, agentId)).map((s) => ({ name: s.name, body: s.body })),
  };
  const repos: RepoLookup = { byFullName: (workspaceId, fullName) => deps.repos.findByFullName(workspaceId, fullName) };
  const installations = new DrizzleInstallationRepository(deps.db);
  const generate = new GenerateCiFiles({
    agents,
    skills,
    repos,
    runner: new FsRunnerBundle(deps.runnerDir ?? DEFAULT_RUNNER_DIR),
    manifests: yamlManifestSerializer,
    workflow: yamlWorkflowValidator,
  });
  const runsReadModel = new DrizzleCiRunsReadModel(deps.db);
  const useCases = {
    generate,
    exportCi: new ExportCi({
      generate,
      zip: new FflateZipWriter(),
      github: new GitHubExportGateway(deps.github),
      installations,
      logger: deps.logger,
    }),
    listAgentInstallations: new ListAgentInstallations({ agents, installations }),
    listRepoInstallations: new ListRepoInstallations({ installations }),
    listCiRuns: new ListCiRuns({ agents, runs: runsReadModel }),
    getCiRun: new GetCiRun({ runs: runsReadModel }),
    refreshCiRuns: new RefreshCiRuns({
      installations,
      runs: new DrizzleCiRunStore(deps.db),
      github: new GitHubIngestGateway(deps.github),
      reader: new ArtifactZipReader(),
      clock: deps.clock ?? { now: () => new Date() },
      logger: deps.logger,
    }),
  };
  return { routes: async (app: FastifyInstance) => ciRoutes(app, useCases) };
}
