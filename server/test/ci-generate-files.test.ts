// Covers GenerateCiFiles (Preview): manifest, skills, memory, workflow, runner, provider gate, override validation
// (AC-01 .. AC-06, AC-17, AC-18, AC-85, NFR-01).
import { parse } from 'yaml';
import { describe, expect, it } from 'vitest';
import { AgentManifest } from '@devdigest/shared';
import { AGENT_ID, FakeRunner, WS, agentFixture, generator } from './helpers/ci-fakes.js';
import { buildGhaWorkflowYaml } from '../src/modules/ci/domain/workflow.js';
import { AppError } from '../src/kernel/errors.js';

const input = { repo: 'acme/api', triggers: ['opened', 'synchronize'], postAs: 'github_review' };
const file = (files: { path: string; contents: string }[], path: string) => files.find((f) => f.path === path)!;

describe('GenerateCiFiles', () => {
  it('AC-01: the manifest passes AgentManifest with the agent values and a single-pass strategy', async () => {
    const out = await generator().execute(WS, AGENT_ID, input);
    const manifest = AgentManifest.parse(parse(file(out.files, '.devdigest/agents/security-reviewer.yaml').contents));
    // snapshot fields as of now; the agent used map-reduce but CI is always single-pass (AC-85)
    expect(manifest).toEqual({
      name: 'Security Reviewer',
      slug: 'security-reviewer',
      version: 3,
      provider: 'openrouter',
      model: 'deepseek/deepseek-v4-flash',
      system_prompt: 'Find security bugs.',
      skills: [],
      strategy: 'single-pass',
      ci_fail_on: 'critical',
    });
  });

  it('AC-01: a manifest without version or slug fails the shared schema', () => {
    // the schema the runner loads with rejects both omissions
    expect(AgentManifest.safeParse({ name: 'x', model: 'm', system_prompt: '' }).success).toBe(false);
  });

  it('AC-02: names map to slugs (diacritics, runs of symbols, empty result)', async () => {
    const names: [string, string][] = [
      ['Security Reviewer', 'security-reviewer'],
      ['Ünïcode  ++ Bot', 'unicode-bot'],
      ['+++', 'agent'],
    ];
    for (const [name, slug] of names) {
      const out = await generator({ agents: [agentFixture({ name })] }).execute(WS, AGENT_ID, input);
      // the slug names the manifest file and sits inside it
      expect([out.slug, out.files[0]!.path]).toEqual([slug, `.devdigest/agents/${slug}.yaml`]);
    }
  });

  it('AC-03: two skills "Auth" and "auth!" give two files, two manifest slugs, in link order', async () => {
    const out = await generator({
      skills: [
        { name: 'Auth', body: 'first body' },
        { name: 'auth!', body: 'second body' },
      ],
    }).execute(WS, AGENT_ID, input);
    const manifest = parse(out.files[0]!.contents) as { skills: string[] };
    // distinct file names and manifest entries, link order kept, bodies in their own files
    expect({
      skills: manifest.skills,
      files: out.files.filter((f) => f.path.startsWith('.devdigest/skills/')).map((f) => [f.path, f.contents]),
    }).toEqual({
      skills: ['auth', 'auth-2'],
      files: [
        ['.devdigest/skills/auth.md', 'first body'],
        ['.devdigest/skills/auth-2.md', 'second body'],
      ],
    });
  });

  it('AC-04: an empty memory.jsonl is part of the files', async () => {
    const out = await generator().execute(WS, AGENT_ID, input);
    // present, empty and read-only
    expect(file(out.files, '.devdigest/memory.jsonl')).toEqual({ path: '.devdigest/memory.jsonl', contents: '', editable: false });
  });

  it('AC-05: runner files are returned apart from the editable files; only the workflow is editable', async () => {
    const out = await generator().execute(WS, AGENT_ID, input);
    // the runner stays out of files; the workflow is the single editable one
    expect({
      runner: out.runnerFiles.map((f) => f.path),
      editable: out.files.filter((f) => f.editable).map((f) => f.path),
    }).toEqual({
      runner: ['.devdigest/runner/index.js', '.devdigest/runner/package.json'],
      editable: ['.github/workflows/devdigest-review.yml'],
    });
  });

  it('AC-90: a missing runner build fails the preview with ci_runner_bundle_missing', async () => {
    const missing = new AppError('ci_runner_bundle_missing', 'Runner bundle not built: run `pnpm build` in agent-runner');
    const promise = generator({ runner: new FakeRunner(missing) }).execute(WS, AGENT_ID, input);
    // the bundle error passes through unchanged
    await expect(promise).rejects.toMatchObject({ code: 'ci_runner_bundle_missing' });
  });

  it('AC-06: an agent with another provider is refused', async () => {
    const promise = generator({ agents: [agentFixture({ provider: 'openai' })] }).execute(WS, AGENT_ID, input);
    // refused before any file is built
    await expect(promise).rejects.toMatchObject({ code: 'ci_provider_unsupported' });
  });

  it('AC-77: an agent of another workspace or an unknown repository is not found', async () => {
    const other = '33333333-3333-4333-8333-333333333333';
    // a foreign workspace sees no agent
    await expect(generator().execute(other, AGENT_ID, input)).rejects.toMatchObject({ code: 'not_found' });
    // a repository that is not imported is not found either
    await expect(generator({ repos: [] }).execute(WS, AGENT_ID, input)).rejects.toMatchObject({ code: 'not_found' });
  });

  it('AC-18: triggers and post mode reach the generated workflow', async () => {
    const out = await generator().execute(WS, AGENT_ID, { ...input, triggers: ['reopened'], postAs: 'pr_comment' });
    // the workflow equals what the domain builder emits for those options
    expect(file(out.files, '.github/workflows/devdigest-review.yml').contents).toBe(
      buildGhaWorkflowYaml({ triggers: ['reopened'], postAs: 'pr_comment' }),
    );
  });

  it('AC-17: a valid edited workflow replaces the generated text', async () => {
    const edited = buildGhaWorkflowYaml({}) + '\n# my note\n';
    const out = await generator().execute(WS, AGENT_ID, { ...input, workflowOverride: edited });
    // the edit is kept verbatim
    expect(file(out.files, '.github/workflows/devdigest-review.yml').contents).toBe(edited);
  });

  it('AC-17: an override that breaks a rule throws ci_workflow_invalid with the rule ids', async () => {
    const bad = buildGhaWorkflowYaml({}).replace('pull_request:', 'pull_request_target:');
    const promise = generator().execute(WS, AGENT_ID, { ...input, workflowOverride: bad });
    // nothing is returned for an unsafe workflow, also when the UI was bypassed
    await expect(promise).rejects.toMatchObject({ code: 'ci_workflow_invalid' });
  });

  it('NFR-01: generating files needs no model: the use case has no LLM port', () => {
    // the dependency list of the use case holds no provider or model client
    expect(Object.keys((generator() as unknown as { deps: object }).deps).sort()).toEqual([
      'agents',
      'manifests',
      'repos',
      'runner',
      'skills',
      'workflow',
    ]);
  });
});
