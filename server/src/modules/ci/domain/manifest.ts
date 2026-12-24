// Adapted from upstream/lesson-7-lab/multiagents-finish:server/src/modules/ci/manifest.ts
// (field building only; YAML serialization and schema validation live in infrastructure/manifest-yaml.ts).
import type { ManifestAgentSource, ManifestFields } from './types.js';

export interface ManifestMeta {
  slug: string;
  version: number;
  /** Skill slugs in link order. */
  skillSlugs: readonly string[];
}

/**
 * Build the manifest fields from an agent, its slug, its version snapshot and its skill slugs.
 * The strategy is always `single-pass` in CI, whatever the agent uses (AC-85).
 */
export function buildAgentManifestFields(agent: ManifestAgentSource, meta: ManifestMeta): ManifestFields {
  return {
    name: agent.name,
    slug: meta.slug,
    version: meta.version,
    provider: agent.provider,
    model: agent.model,
    system_prompt: agent.system_prompt,
    skills: [...meta.skillSlugs],
    strategy: 'single-pass',
    ci_fail_on: agent.ci_fail_on,
  };
}
