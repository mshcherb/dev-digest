// Covers:
// - buildAgentManifestFields maps agent + slug + version + skill slugs into the manifest fields, in link order (AC-01, AC-03)
// - the strategy is forced to single-pass whatever the agent uses (AC-01, AC-85)
// - serializeAgentManifestYaml output passes the shared AgentManifest schema via yaml.parse (AC-01)
// - a manifest without version or slug fails the schema (AC-01)
// - prompts with newlines, quotes, backslashes, tabs and ": " survive the round trip
// - empty skills serialize to an empty list; output is deterministic with a fixed key order
// - serializing fields without a version throws
import { AgentManifest } from '@devdigest/shared';
import { parse } from 'yaml';
import { describe, expect, it } from 'vitest';
import { buildAgentManifestFields } from '../src/modules/ci/domain/manifest.js';
import type { ManifestAgentSource } from '../src/modules/ci/domain/types.js';
import { serializeAgentManifestYaml } from '../src/modules/ci/infrastructure/manifest-yaml.js';

const AGENT: ManifestAgentSource = {
  name: 'Security Reviewer',
  provider: 'openrouter',
  model: 'openai/gpt-4o-mini',
  system_prompt: 'You are a strict security reviewer.\nFlag anything suspicious.',
  strategy: 'map-reduce',
  ci_fail_on: 'warning',
};

const META = { slug: 'security-reviewer', version: 3, skillSlugs: ['style-guide', 'secret-scanner'] };

describe('buildAgentManifestFields', () => {
  it('AC-01: carries name, slug, version, provider, model, prompt, skills in link order and ci_fail_on', () => {
    const fields = buildAgentManifestFields(AGENT, META);
    expect(fields.name).toBe('Security Reviewer');
    expect(fields.slug).toBe('security-reviewer');
    expect(fields.version).toBe(3);
    expect(fields.provider).toBe('openrouter');
    expect(fields.model).toBe('openai/gpt-4o-mini');
    expect(fields.system_prompt).toBe(AGENT.system_prompt);
    // Link order, not alphabetical.
    expect(fields.skills).toEqual(['style-guide', 'secret-scanner']);
    expect(fields.ci_fail_on).toBe('warning');
  });

  it('AC-85: forces strategy single-pass for map-reduce and auto agents', () => {
    expect(buildAgentManifestFields(AGENT, META).strategy).toBe('single-pass');
    expect(buildAgentManifestFields({ ...AGENT, strategy: 'auto' }, META).strategy).toBe('single-pass');
  });

  it('AC-01: an agent without skills gives an empty list', () => {
    expect(buildAgentManifestFields(AGENT, { ...META, skillSlugs: [] }).skills).toEqual([]);
  });
});

describe('serializeAgentManifestYaml', () => {
  it('AC-01: yaml.parse + AgentManifest.safeParse give back the fields', () => {
    const fields = buildAgentManifestFields(AGENT, META);
    const result = AgentManifest.safeParse(parse(serializeAgentManifestYaml(fields)));

    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data).toEqual(fields);
    }
  });

  it('AC-01: a manifest without version or slug fails the shared schema', () => {
    const doc = parse(serializeAgentManifestYaml(buildAgentManifestFields(AGENT, META))) as Record<string, unknown>;
    const { version: _v, ...noVersion } = doc;
    const { slug: _s, ...noSlug } = doc;
    expect(AgentManifest.safeParse(noVersion).success).toBe(false);
    expect(AgentManifest.safeParse(noSlug).success).toBe(false);
  });

  it.each([
    ['newline, quotes, backslash, tab', 'Line one.\nLine "two" with a backslash \\ and a tab\tend.'],
    ['colon-space and hash', 'Rule: never trust input # not a comment\n- not a list item'],
    ['leading and trailing whitespace', '  padded  \n'],
    ['yaml-looking scalar', 'true'],
    ['empty prompt', ''],
  ])('E-1: round-trips a system_prompt with %s (source: the prompt is free text, the runner must read it back unchanged)', (_label, prompt) => {
    const fields = buildAgentManifestFields({ ...AGENT, system_prompt: prompt }, META);
    const parsed = AgentManifest.safeParse(parse(serializeAgentManifestYaml(fields)));
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.system_prompt).toBe(prompt);
    }
  });

  it('AC-03: empty skills become [] and parse as an empty list', () => {
    const fields = buildAgentManifestFields(AGENT, { ...META, skillSlugs: [] });
    const doc = parse(serializeAgentManifestYaml(fields)) as Record<string, unknown>;
    expect(doc.skills).toEqual([]);
  });

  it('E-2: output is deterministic with a fixed key order (source: stable files, no spurious diffs on re-export)', () => {
    const fields = buildAgentManifestFields(AGENT, META);
    const first = serializeAgentManifestYaml(fields);
    expect(serializeAgentManifestYaml(buildAgentManifestFields(AGENT, META))).toBe(first);
    expect(Object.keys(parse(first) as object)).toEqual([
      'name',
      'slug',
      'version',
      'provider',
      'model',
      'system_prompt',
      'skills',
      'strategy',
      'ci_fail_on',
    ]);
  });

  it('AC-01: throws when the version is missing', () => {
    const fields = buildAgentManifestFields(AGENT, META);
    const broken = { ...fields, version: undefined } as unknown as typeof fields;
    expect(() => serializeAgentManifestYaml(broken)).toThrow();
  });
});
