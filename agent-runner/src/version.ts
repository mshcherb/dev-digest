import runnerPackage from '../package.json';
import reviewerCorePackage from '../../reviewer-core/package.json';

/**
 * Version info reported in every artifact (AC-28). Both JSON files are
 * inlined by ncc at build time, so the shipped bundle needs nothing from disk.
 */
export const RUNNER_VERSION: string = runnerPackage.version;
export const REVIEWER_CORE_VERSION: string = reviewerCorePackage.version;

/** Versions the run depends on: at most a handful of entries, values well under 64 chars. */
export function dependencies(): Record<string, string> {
  return {
    '@devdigest/reviewer-core': REVIEWER_CORE_VERSION,
    node: process.versions.node,
  };
}
