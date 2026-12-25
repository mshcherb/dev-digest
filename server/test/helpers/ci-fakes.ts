/**
 * In-memory fakes of the CI application ports, shared by the CI unit tests (no Postgres, no network).
 * The YAML helpers are the real ones: they are pure.
 */
import type {
  AgentForCi,
  AgentSource,
  ArchiveWriter,
  GitHubExport,
  InstallationRepository,
  NewInstallation,
  RepoInfo,
  RepoLookup,
  RunnerBundle,
  RunnerFile,
  SkillForCi,
  SkillSource,
} from '../../src/modules/ci/application/ports.js';
import type { Installation, InstallationStatus } from '../../src/modules/ci/domain/installation.js';
import { nextWorkflowVersion } from '../../src/modules/ci/domain/installation.js';
import { GenerateCiFiles } from '../../src/modules/ci/application/generate-files.js';
import {
  yamlManifestSerializer,
  yamlWorkflowValidator,
} from '../../src/modules/ci/infrastructure/manifest-serializer.js';

export const WS = '11111111-1111-4111-8111-111111111111';
export const AGENT_ID = '22222222-2222-4222-8222-222222222222';

export const agentFixture = (over: Partial<AgentForCi> = {}): AgentForCi => ({
  id: AGENT_ID,
  name: 'Security Reviewer',
  version: 3,
  provider: 'openrouter',
  model: 'deepseek/deepseek-v4-flash',
  system_prompt: 'Find security bugs.',
  strategy: 'map-reduce',
  ci_fail_on: 'critical',
  ...over,
});

export const runnerFixture = (): RunnerFile[] => [
  { path: '.devdigest/runner/index.js', sizeBytes: 11, contents: 'run();/*x*/' },
  { path: '.devdigest/runner/package.json', sizeBytes: 2, contents: '{}' },
];

export class FakeAgents implements AgentSource {
  constructor(private readonly agents: AgentForCi[] = [agentFixture()], private readonly workspace = WS) {}
  async get(workspaceId: string, agentId: string) {
    if (workspaceId !== this.workspace) return null;
    return this.agents.find((a) => a.id === agentId) ?? null;
  }
}

export class FakeSkills implements SkillSource {
  constructor(private readonly skills: SkillForCi[] = []) {}
  async promptSkills() {
    return this.skills;
  }
}

export class FakeRepos implements RepoLookup {
  constructor(private readonly known: string[] = ['acme/api']) {}
  async byFullName(_ws: string, fullName: string) {
    return this.known.includes(fullName) ? { id: 'repo-1', fullName } : null;
  }
}

export class FakeRunner implements RunnerBundle {
  constructor(private readonly files: RunnerFile[] | Error = runnerFixture()) {}
  async list() {
    if (this.files instanceof Error) throw this.files;
    return this.files;
  }
}

export class FakeZip implements ArchiveWriter {
  calls: { path: string; contents: string }[][] = [];
  zip(files: readonly { path: string; contents: string }[]) {
    this.calls.push([...files]);
    return new Uint8Array([80, 75]);
  }
}

export function generator(over: { agents?: AgentForCi[]; skills?: SkillForCi[]; runner?: RunnerBundle; repos?: string[] } = {}) {
  return new GenerateCiFiles({
    agents: new FakeAgents(over.agents),
    skills: new FakeSkills(over.skills),
    repos: new FakeRepos(over.repos),
    runner: over.runner ?? new FakeRunner(),
    manifests: yamlManifestSerializer,
    workflow: yamlWorkflowValidator,
  });
}

/** In-memory installation store with the same version rule as the Drizzle one. */
export class FakeInstallations implements InstallationRepository {
  rows: { workspaceId: string; row: Installation }[] = [];
  private seq = 0;
  /** Accepts any status so tests can seed `merged` rows the real flow only reaches through ingest. */
  async create(workspaceId: string, d: Omit<NewInstallation, 'status'> & { status: InstallationStatus }): Promise<Installation> {
    const versions = this.rows
      .filter((r) => r.workspaceId === workspaceId && r.row.repoGithubId === d.repoGithubId)
      .map((r) => r.row.workflowVersion);
    const row: Installation = {
      id: `inst-${++this.seq}`,
      targetType: 'gha',
      workflowVersion: nextWorkflowVersion(versions),
      installedAt: new Date('2026-12-25T10:00:00Z'),
      lastSyncedAt: null,
      ...d,
    };
    this.rows.push({ workspaceId, row });
    return row;
  }
  async listByAgent(workspaceId: string, agentId: string) {
    return this.rows.filter((r) => r.workspaceId === workspaceId && r.row.agentId === agentId).map((r) => r.row);
  }
  async listByRepo(workspaceId: string, repo: string) {
    return this.rows.filter((r) => r.workspaceId === workspaceId && r.row.repo === repo).map((r) => r.row);
  }
  async getById(workspaceId: string, id: string) {
    return this.rows.find((r) => r.workspaceId === workspaceId && r.row.id === id)?.row ?? null;
  }
  async markFailed(_ws: string, id: string, error: string) {
    const r = this.rows.find((x) => x.row.id === id);
    if (r) r.row = { ...r.row, status: 'failed', error };
  }
}

/** Records every export call; failures are injected per method. */
export class FakeGitHubExport implements GitHubExport {
  calls: string[] = [];
  commits: { defaultBranch: string; files: string[]; deletePaths: string[]; resetToBase: boolean; message: string }[] = [];
  prs: { defaultBranch: string; title: string; body: string }[] = [];
  constructor(
    public opts: {
      info?: RepoInfo;
      existingPr?: { url: string; number: number } | null;
      fail?: Partial<Record<'repoInfo' | 'findOpenPr' | 'commit' | 'openPr', Error>>;
    } = {},
  ) {}
  async repoInfo() {
    this.calls.push('repoInfo');
    if (this.opts.fail?.repoInfo) throw this.opts.fail.repoInfo;
    return this.opts.info ?? { githubId: 4242, defaultBranch: 'main' };
  }
  async findOpenPr() {
    this.calls.push('findOpenPr');
    if (this.opts.fail?.findOpenPr) throw this.opts.fail.findOpenPr;
    return this.opts.existingPr ?? null;
  }
  async commit(i: Parameters<GitHubExport['commit']>[0]) {
    this.calls.push('commit');
    if (this.opts.fail?.commit) throw this.opts.fail.commit;
    this.commits.push({
      defaultBranch: i.defaultBranch,
      files: i.files.map((f) => f.path),
      deletePaths: [...i.deletePaths],
      resetToBase: i.resetToBase,
      message: i.message,
    });
  }
  async openPr(i: Parameters<GitHubExport['openPr']>[0]) {
    this.calls.push('openPr');
    if (this.opts.fail?.openPr) throw this.opts.fail.openPr;
    this.prs.push({ defaultBranch: i.defaultBranch, title: i.title, body: i.body });
    return { url: 'https://github.com/acme/api/pull/9', number: 9 };
  }
}
