import runnerPackage from '../package.json';

/**
 * Version info reported in every artifact (AC-28). The runner's own package.json is inlined by ncc at
 * build time, so the shipped bundle needs nothing from disk. The reviewer-core version is a constant:
 * importing `../../reviewer-core/package.json` would cross a package boundary. `version.test.ts` fails
 * when the constant drifts from `reviewer-core/package.json`.
 */
export const RUNNER_VERSION: string = runnerPackage.version;
export const REVIEWER_CORE_VERSION = '0.0.0';

/** Versions the run depends on: at most a handful of entries, values well under 64 chars. */
export function dependencies(): Record<string, string> {
  return {
    '@devdigest/reviewer-core': REVIEWER_CORE_VERSION,
    node: process.versions.node,
  };
}
