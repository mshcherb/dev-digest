import type { CiRun } from "@devdigest/shared";

/** A CI run row; override what a test cares about. */
export function ciRun(over: Partial<CiRun> = {}): CiRun {
  return {
    id: "r1",
    ci_installation_id: "i1",
    agent_id: "ag1",
    agent_name: "Security Reviewer",
    agent_version: 2,
    repo: "acme/api",
    pr_number: 7,
    pr_id: null,
    pr_title: "Fix login",
    commit_sha: "abcdef0123456789abcdef0123456789abcdef01",
    status: "succeeded",
    verdict: "comment",
    score: 80,
    blockers: 0,
    critical: 1,
    warning: 2,
    suggestion: 3,
    findings_count: 6,
    tokens_in: 100,
    tokens_out: 50,
    cost_usd: 0.0123,
    duration_ms: 65_000,
    ran_at: "2026-12-10T10:00:00.000Z",
    actions_run_id: 99,
    actions_run_attempt: 1,
    job_url: "https://github.com/acme/api/actions/runs/99",
    runner_version: "1.2.3",
    model: "anthropic/claude",
    ...over,
  };
}
