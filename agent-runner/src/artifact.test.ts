import { describe, it, expect } from 'vitest';
import type { Finding } from '@devdigest/shared';
import { CiResultArtifact } from '@devdigest/shared';
import { buildSucceededArtifact, buildFailedArtifact, type BuildSucceededInput } from './artifact.js';
import { RUNNER_VERSION } from './version.js';

const identity = {
  repo: 'acme/widgets',
  repoId: 4242,
  prNumber: 12,
  headSha: 'headsha123',
  runId: 9001,
  runAttempt: 2,
};
const manifest = {
  name: 'Security Reviewer',
  slug: 'security-reviewer',
  version: 3,
  provider: 'openrouter' as const,
  model: 'deepseek/deepseek-v4-flash',
};

function finding(i: number, severity: Finding['severity'], over: Partial<Finding> = {}): Finding {
  return {
    id: `f${i}`,
    severity,
    category: 'bug',
    title: `t${i}`,
    file: 'a.ts',
    start_line: i,
    end_line: i,
    rationale: 'r',
    confidence: 0.5,
    kind: 'finding',
    ...over,
  } as Finding;
}

function input(findings: Finding[]): BuildSucceededInput {
  return {
    identity,
    manifest,
    findings,
    verdict: 'request_changes',
    score: 60,
    blockers: 2,
    gateTriggered: true,
    tokensIn: 100,
    tokensOut: 50,
    costUsd: 0.002,
    durationMs: 1234.4,
  };
}

describe('buildSucceededArtifact', () => {
  it('AC-28: fills identity, manifest snapshot, versions, gate result and counts', () => {
    const a = buildSucceededArtifact(input([finding(1, 'CRITICAL'), finding(2, 'WARNING')]));
    // Expected: every field of the v2 contract is resolved and the result parses.
    expect(CiResultArtifact.safeParse(a).success).toBe(true);
    expect(a).toMatchObject({
      schema_version: 2,
      status: 'succeeded',
      error: null,
      post_error: null,
      repo: 'acme/widgets',
      repo_id: 4242,
      pr_number: 12,
      commit_sha: 'headsha123',
      run_id: 9001,
      run_attempt: 2,
      agent: 'Security Reviewer',
      agent_slug: 'security-reviewer',
      agent_version: 3,
      provider: 'openrouter',
      model: 'deepseek/deepseek-v4-flash',
      runner_version: RUNNER_VERSION,
      verdict: 'request_changes',
      score: 60,
      blockers: 2,
      gate_triggered: true,
      findings_count: 2,
      critical: 1,
      warning: 1,
      suggestion: 0,
      tokens_in: 100,
      tokens_out: 50,
      cost_usd: 0.002,
      duration_ms: 1234,
      findings_truncated: false,
    });
    expect(a.dependencies).toHaveProperty('node');
    expect(a.dependencies).toHaveProperty('@devdigest/reviewer-core');
  });

  it('AC-32: 120 findings keep the 100 most severe, flag truncation and count all 120', () => {
    const findings = [
      ...Array.from({ length: 60 }, (_, i) => finding(i, 'SUGGESTION')),
      ...Array.from({ length: 30 }, (_, i) => finding(100 + i, 'WARNING')),
      ...Array.from({ length: 30 }, (_, i) => finding(200 + i, 'CRITICAL')),
    ];
    const a = buildSucceededArtifact(input(findings));
    // Expected: 30 CRITICAL + 30 WARNING + 40 SUGGESTION kept; counts come from all 120.
    expect(a.findings).toHaveLength(100);
    expect(a.findings_truncated).toBe(true);
    expect(a.findings_count).toBe(120);
    expect([a.critical, a.warning, a.suggestion]).toEqual([30, 30, 60]);
    expect(a.findings.slice(0, 30).every((f) => f.severity === 'CRITICAL')).toBe(true);
    expect(a.findings.filter((f) => f.severity === 'SUGGESTION')).toHaveLength(40);
  });

  it('AC-32: title is cut to 300, rationale and suggestion to 4000 characters', () => {
    const a = buildSucceededArtifact(
      input([
        finding(1, 'WARNING', {
          title: 'T'.repeat(900),
          rationale: 'R'.repeat(9000),
          suggestion: 'S'.repeat(9000),
        } as Partial<Finding>),
      ]),
    );
    const f = a.findings[0]!;
    expect(f.title).toHaveLength(300);
    expect(f.rationale).toHaveLength(4000);
    expect(f.suggestion).toHaveLength(4000);
  });

  it('AC-82: a post error is carried in post_error and the status stays succeeded', () => {
    const a = buildSucceededArtifact({ ...input([]), postError: 'GitHub 403' });
    expect(a.status).toBe('succeeded');
    expect(a.post_error).toBe('GitHub 403');
  });
});

describe('buildFailedArtifact', () => {
  it('AC-29: a failed artifact passes the schema, has no findings and keeps resolved identity', () => {
    const a = buildFailedArtifact({ identity, manifest, error: 'boom', durationMs: 5 });
    expect(CiResultArtifact.safeParse(a).success).toBe(true);
    expect(a).toMatchObject({
      status: 'failed',
      error: 'boom',
      repo_id: 4242,
      pr_number: 12,
      agent_slug: 'security-reviewer',
      verdict: null,
      gate_triggered: null,
      findings: [],
      findings_count: 0,
    });
  });

  it('AC-29: with nothing resolved, identity and agent fields are null', () => {
    const a = buildFailedArtifact({
      identity: { repo: '', repoId: null, prNumber: null, headSha: null, runId: null, runAttempt: null },
      error: 'no manifest',
      durationMs: 0,
    });
    expect(CiResultArtifact.safeParse(a).success).toBe(true);
    expect(a.agent).toBeNull();
    expect(a.model).toBeNull();
    expect(a.pr_number).toBeNull();
  });

  it('AC-30: the error is cut to 500 characters', () => {
    const a = buildFailedArtifact({ identity, error: 'e'.repeat(2000), durationMs: 0 });
    expect(a.error).toHaveLength(500);
  });
});
