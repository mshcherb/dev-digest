// Adapted from upstream/lesson-7-lab/multiagents-finish:server/src/modules/ci/manifest.ts
// (upstream wrote YAML by hand; here the `yaml` library emits it after the shared schema validates the fields).
import { AgentManifest } from '@devdigest/shared';
import { stringify } from 'yaml';
import type { ManifestFields } from '../domain/types.js';

/** Fixed key order: output is deterministic, so a re-export gives no spurious diff. */
const KEY_ORDER = [
  'name',
  'slug',
  'version',
  'provider',
  'model',
  'system_prompt',
  'skills',
  'strategy',
  'ci_fail_on',
] as const;

/**
 * Validate the fields with the same schema the runner loads manifests with, then emit YAML.
 * Throws (ZodError) when a field such as `version` or `slug` is missing or invalid (AC-01).
 */
export function serializeAgentManifestYaml(fields: ManifestFields): string {
  const manifest = AgentManifest.parse(fields);
  const ordered: Record<string, unknown> = {};
  for (const key of KEY_ORDER) {
    ordered[key] = manifest[key];
  }
  return stringify(ordered, { lineWidth: 0 });
}
