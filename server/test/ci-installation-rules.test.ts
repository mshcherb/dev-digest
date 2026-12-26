// Covers the pure installation rules of the CI module: workflow versions (AC-22), conflicting installations (AC-15)
// and manifest cleanup of a replacement (AC-27).
import { describe, expect, it } from 'vitest';
import {
  conflictingInstallations,
  installationsToReplace,
  manifestPathsToDelete,
  nextWorkflowVersion,
  type InstallationStatus,
} from '../src/modules/ci/domain/installation.js';

const row = (agentId: string, agentSlug: string, status: InstallationStatus) => ({ agentId, agentSlug, status });

describe('nextWorkflowVersion', () => {
  it('AC-22: the first export to a repository is version 1', () => {
    // no earlier installation: version 1
    expect(nextWorkflowVersion([])).toBe(1);
  });

  it('AC-22: later exports use the highest stored version plus 1, whatever the order', () => {
    // 3 is the highest stored version, so the next is 4
    expect(nextWorkflowVersion([2, 3, 1])).toBe(4);
  });
});

describe('conflictingInstallations', () => {
  const installs = [
    row('a', 'a', 'pr_open'),
    row('b', 'b', 'merged'),
    row('c', 'c', 'closed'),
    row('d', 'd', 'failed'),
    row('e', 'e', 'replaced'),
  ];

  it('AC-15: another agent with a pending or merged installation is a conflict', () => {
    // agent x conflicts with the pending installation of a and the merged one of b only
    expect(conflictingInstallations(installs, 'x').map((i) => i.agentId)).toEqual(['a', 'b']);
  });

  it('AC-15: the exporting agent never conflicts with itself', () => {
    // the same agent re-exporting is an update, not a replacement
    expect(conflictingInstallations(installs, 'a').map((i) => i.agentId)).toEqual(['b']);
  });
});

describe('manifestPathsToDelete', () => {
  it('AC-27: removes the manifest of every other live slug so one manifest is left', () => {
    const installs = [row('a', 'old-agent', 'merged'), row('b', 'pending', 'pr_open'), row('c', 'new-agent', 'merged')];
    // the new slug stays; the other two manifests go, in a stable order
    expect(manifestPathsToDelete(installs, 'new-agent')).toEqual([
      '.devdigest/agents/old-agent.yaml',
      '.devdigest/agents/pending.yaml',
    ]);
  });

  it('AC-27: failed, closed and replaced installations have no manifest to delete, and a slug is listed once', () => {
    const installs = [
      row('a', 'gone', 'replaced'),
      row('b', 'never', 'closed'),
      row('c', 'broken', 'failed'),
      row('d', 'twice', 'merged'),
      row('e', 'twice', 'pr_open'),
    ];
    // only the live slug `twice`, once
    expect(manifestPathsToDelete(installs, 'new')).toEqual(['.devdigest/agents/twice.yaml']);
  });
});

describe('installationsToReplace', () => {
  it('AC-27: only other agents merged installations are replaced when an export merges', () => {
    const installs = [row('a', 'a', 'merged'), row('b', 'b', 'merged'), row('c', 'c', 'pr_open'), row('b', 'b', 'closed')];
    // agent a merged: b's merged row is replaced; its own, the pending and the closed row stay
    expect(installationsToReplace(installs, 'a')).toEqual([row('b', 'b', 'merged')]);
  });
});
