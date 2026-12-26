// New for this repo: builds the files of one export (manifest, skills, memory, workflow, runner) for preview, PR and zip.
import { AppError, NotFoundError } from '../../../kernel/errors.js';
import {
  MEMORY_FILE_PATH,
  agentManifestPath,
  skillFilePath,
} from '../domain/constants.js';
import { parseRepoSlug } from '../domain/helpers.js';
import { buildAgentManifestFields } from '../domain/manifest.js';
import { disambiguateSlug, slugify } from '../domain/slug.js';
import type { GeneratedFile } from '../domain/types.js';
import { buildGhaWorkflowFile } from '../domain/workflow.js';
import type {
  AgentForCi,
  AgentSource,
  ManifestSerializer,
  RepoLookup,
  RunnerBundle,
  RunnerFile,
  SkillSource,
  WorkflowValidator,
} from './ports.js';

export interface GenerateInput {
  /** "owner/name" */
  repo: string;
  triggers: readonly string[];
  postAs: string;
  /** Edited workflow text; validated like any workflow before it is returned. */
  workflowOverride?: string | undefined;
}

export interface GeneratedCiFiles {
  /** Manifest, skills, memory and workflow: the files the preview shows; only the workflow is editable. */
  files: GeneratedFile[];
  /** The bundled runner: shown by size only, always read-only. */
  runnerFiles: RunnerFile[];
  agent: AgentForCi;
  /** Slug of the agent at this export (AC-02). */
  slug: string;
}

export class GenerateCiFiles {
  constructor(
    private readonly deps: {
      agents: AgentSource;
      skills: SkillSource;
      repos: RepoLookup;
      runner: RunnerBundle;
      manifests: ManifestSerializer;
      workflow: WorkflowValidator;
    },
  ) {}

  async execute(workspaceId: string, agentId: string, input: GenerateInput): Promise<GeneratedCiFiles> {
    const { agents, skills, repos, runner, manifests, workflow } = this.deps;
    const agent = await agents.get(workspaceId, agentId);
    if (!agent) throw new NotFoundError('Agent not found');
    // AC-06: the CI runner talks to OpenRouter only.
    if (agent.provider !== 'openrouter') {
      throw new AppError('ci_provider_unsupported', 'The CI runner supports OpenRouter models only');
    }
    parseRepoSlug(input.repo);
    if (!(await repos.byFullName(workspaceId, input.repo))) throw new NotFoundError('Repository not found');

    // The edit is untrusted whatever the UI did: it passes the same rules before anything leaves this method.
    if (input.workflowOverride !== undefined) workflow.assertValid(input.workflowOverride);

    const linked = await skills.promptSkills(workspaceId, agentId);
    const usedSlugs = new Set<string>();
    const skillFiles: GeneratedFile[] = [];
    const skillSlugs: string[] = [];
    for (const skill of linked) {
      const slug = disambiguateSlug(slugify(skill.name), usedSlugs);
      usedSlugs.add(slug);
      skillSlugs.push(slug);
      skillFiles.push({ path: skillFilePath(slug), contents: skill.body, editable: false });
    }

    const slug = slugify(agent.name);
    const fields = buildAgentManifestFields(agent, { slug, version: agent.version, skillSlugs });
    const manifest: GeneratedFile = {
      path: agentManifestPath(slug),
      contents: manifests.yaml(fields),
      editable: false,
    };
    const memory: GeneratedFile = { path: MEMORY_FILE_PATH, contents: '', editable: false };

    const generated = buildGhaWorkflowFile({ triggers: input.triggers, postAs: input.postAs });
    const workflowFile: GeneratedFile =
      input.workflowOverride !== undefined ? { ...generated, contents: input.workflowOverride } : generated;

    const runnerFiles = await runner.list();
    return { files: [manifest, ...skillFiles, memory, workflowFile], runnerFiles, agent, slug };
  }
}
