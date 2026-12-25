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
      mergedAt: null,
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
  async listPolled(workspaceId: string) {
    return this.rows
      .filter((r) => r.workspaceId === workspaceId && (r.row.status === 'pr_open' || r.row.status === 'merged'))
      .map((r) => r.row);
  }
  private patch(workspaceId: string, ids: readonly string[], from: InstallationStatus | null, set: Partial<Installation>) {
    for (const r of this.rows) {
      if (r.workspaceId === workspaceId && ids.includes(r.row.id) && (from === null || r.row.status === from)) {
        r.row = { ...r.row, ...set };
      }
    }
  }
  async markMerged(workspaceId: string, id: string, mergedAt: Date) {
    this.patch(workspaceId, [id], 'pr_open', { status: 'merged', mergedAt });
  }
  async markClosed(workspaceId: string, id: string) {
    this.patch(workspaceId, [id], 'pr_open', { status: 'closed' });
  }
  async markReplaced(workspaceId: string, ids: readonly string[]) {
    this.patch(workspaceId, ids, 'merged', { status: 'replaced' });
  }
  async listLinkable(workspaceId: string, repoGithubId: number) {
    return this.rows
      .filter((r) => r.workspaceId === workspaceId && r.row.repoGithubId === repoGithubId && r.row.mergedAt !== null)
      .map((r) => r.row);
  }
  async touchSynced(workspaceId: string, id: string, at: Date) {
    this.patch(workspaceId, [id], null, { lastSyncedAt: at });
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

// ---------------------------------------------------------------------------------------------------------------
// Ingest fakes (no Postgres, no network)
// ---------------------------------------------------------------------------------------------------------------
import type {
  AcceptedRun,
  ArtifactDownload,
  ArtifactReader,
  ArtifactReadOutcome,
  CiRunStore,
  FailedRun,
  GitHubIngest,
  PullState,
  SeenRun,
} from '../../src/modules/ci/application/ports.js';
import {
  runKey,
  type IngestArtifact,
  type IngestArtifactRef,
  type IngestRun,
} from '../../src/modules/ci/domain/ingest-rules.js';

/** One stored CI run, the way the store was asked to save it. */
export type SavedRun =
  | { kind: 'accepted'; record: AcceptedRun }
  | { kind: 'failed'; record: FailedRun }
  | { kind: 'seen'; record: SeenRun };

export class FakeCiRunStore implements CiRunStore {
  saved: SavedRun[] = [];
  private keys = new Set<string>();
  private key = (repoGithubId: number, run: IngestRun) => `${repoGithubId}|${runKey(run.id, run.attempt)}`;
  async knownKeys(_ws: string, repoGithubId: number, attempts: readonly { runId: number; attempt: number }[]) {
    const out = new Set<string>();
    for (const a of attempts) {
      if (this.keys.has(`${repoGithubId}|${runKey(a.runId, a.attempt)}`)) out.add(runKey(a.runId, a.attempt));
    }
    return out;
  }
  private add(repoGithubId: number, run: IngestRun): boolean {
    const k = this.key(repoGithubId, run);
    if (this.keys.has(k)) return false;
    this.keys.add(k);
    return true;
  }
  async saveAccepted(_ws: string, record: AcceptedRun) {
    if (!this.add(record.installation.repoGithubId, record.run)) return false;
    this.saved.push({ kind: 'accepted', record });
    return true;
  }
  async saveFailed(_ws: string, record: FailedRun) {
    if (!this.add(record.repoGithubId, record.run)) return false;
    this.saved.push({ kind: 'failed', record });
    return true;
  }
  async saveSeen(_ws: string, record: SeenRun) {
    if (!this.add(record.repoGithubId, record.run)) return false;
    this.saved.push({ kind: 'seen', record });
    return true;
  }
  of(kind: SavedRun['kind']) {
    return this.saved.filter((s) => s.kind === kind);
  }
}

/** GitHub reads of the ingest: counts every call, answers from tables, can hold a call open. */
export class FakeIngestGitHub implements GitHubIngest {
  calls: string[] = [];
  /** `owner/name` to runs; null answers "workflow not found". */
  runs: Record<string, IngestRun[] | null> = {};
  artifacts: Record<number, IngestArtifactRef[]> = {};
  downloads: Record<number, ArtifactDownload> = {};
  /** `owner/name#n` to state; a missing key is open. */
  prStates: Record<string, PullState> = {};
  failListing: Record<string, Error> = {};
  gate: Promise<void> | null = null;

  count(prefix: string) {
    return this.calls.filter((c) => c.startsWith(prefix)).length;
  }
  async prState(repo: { owner: string; name: string }, n: number): Promise<PullState> {
    this.calls.push(`pr:${repo.owner}/${repo.name}#${n}`);
    return this.prStates[`${repo.owner}/${repo.name}#${n}`] ?? { state: 'open', merged: false, mergedAt: null };
  }
  async listRuns(repo: { owner: string; name: string }, perPage: number) {
    const name = `${repo.owner}/${repo.name}`;
    this.calls.push(`runs:${name}:${perPage}`);
    if (this.gate) await this.gate;
    const fail = this.failListing[name];
    if (fail) throw fail;
    const runs = this.runs[name];
    return runs ? { found: true as const, runs } : { found: false as const };
  }
  async listArtifacts(_repo: { owner: string; name: string }, runId: number) {
    this.calls.push(`artifacts:${runId}`);
    return this.artifacts[runId] ?? [];
  }
  async download(_repo: { owner: string; name: string }, artifactId: number, maxBytes: number): Promise<ArtifactDownload> {
    this.calls.push(`download:${artifactId}:${maxBytes}`);
    return this.downloads[artifactId] ?? { ok: true, bytes: new TextEncoder().encode(String(artifactId)) };
  }
}

/** The "zip" is the artifact id as text; the outcome comes from a table or from the matching good artifact. */
export class FakeArtifactReader implements ArtifactReader {
  outcomes: Record<number, ArtifactReadOutcome> = {};
  constructor(private readonly good: (artifactId: number) => IngestArtifact) {}
  read(zip: Uint8Array, _digest: string | null): ArtifactReadOutcome {
    const id = Number(new TextDecoder().decode(zip));
    return this.outcomes[id] ?? { ok: true, artifact: this.good(id), digest: 'unavailable' };
  }
}
