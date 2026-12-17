/**
 * Eval error constructors (domain ring): one per code, fixed text, safe details, and the
 * HTTP status each code maps to in `http/error-status.ts`.
 */
import { describe, it, expect } from 'vitest';
import { AppError, ConfigError } from '../src/kernel/errors.js';
import { ERROR_STATUS, statusForErrorCode } from '../src/http/error-status.js';
import {
  caseExists,
  caseNotConfirmed,
  diffTooLarge,
  diffUnavailable,
  findingAgentMissing,
  findingNotDecided,
  findingNotInDiff,
  noConfirmedCases,
  providerKeyMissing,
  runInProgress,
  runNotComparable,
  tooManyCases,
} from '../src/modules/evals/domain/errors.js';

const CASE_ID = '11111111-1111-4111-8111-111111111111';
const RUN_ID = '22222222-2222-4222-8222-222222222222';

describe('eval errors', () => {
  it('AC-08: eval_diff_unavailable is 409 with fixed text and no details', () => {
    // The finding's file has no diff in the clone or in the stored patches.
    const e = diffUnavailable();
    expect(e).toBeInstanceOf(AppError);
    expect(e.code).toBe('eval_diff_unavailable');
    expect(statusForErrorCode(e.code)).toBe(409);
    expect(e.details).toBeUndefined();
    expect(e.message.length).toBeGreaterThan(0);
  });

  it('AC-09: eval_diff_too_large is 422 and carries the limit', () => {
    // The file diff is over the character limit; the limit is shown, never the diff.
    const e = diffTooLarge(100_000);
    expect(e.code).toBe('eval_diff_too_large');
    expect(statusForErrorCode(e.code)).toBe(422);
    expect(e.details).toEqual({ limit: 100_000 });
  });

  it('AC-10: eval_finding_not_in_diff is 409 and says the PR has changed', () => {
    // The finding's lines no longer meet a hunk of the current diff.
    const e = findingNotInDiff();
    expect(e.code).toBe('eval_finding_not_in_diff');
    expect(statusForErrorCode(e.code)).toBe(409);
    expect(e.message).toMatch(/changed/i);
  });

  it('AC-12: eval_case_exists is 409 and names the existing case', () => {
    // A second conversion of one finding points at the case that is already there.
    const e = caseExists(CASE_ID);
    expect(e.code).toBe('eval_case_exists');
    expect(statusForErrorCode(e.code)).toBe(409);
    expect(e.details).toEqual({ case_id: CASE_ID });
  });

  it('AC-31: eval_run_in_progress is 409 and names the running run', () => {
    // A second start for an agent that is running reports the id of the run in progress.
    const e = runInProgress(RUN_ID);
    expect(e.code).toBe('eval_run_in_progress');
    expect(statusForErrorCode(e.code)).toBe(409);
    expect(e.details).toEqual({ run_id: RUN_ID });
  });

  it('AC-32: no confirmed case and draft case are 409 with their own codes', () => {
    // Both refusals happen before any run is stored.
    const none = noConfirmedCases();
    const draft = caseNotConfirmed(CASE_ID);
    expect(none.code).toBe('eval_no_confirmed_cases');
    expect(statusForErrorCode(none.code)).toBe(409);
    expect(none.details).toBeUndefined();
    expect(draft.code).toBe('eval_case_not_confirmed');
    expect(statusForErrorCode(draft.code)).toBe(409);
    expect(draft.details).toEqual({ case_id: CASE_ID });
  });

  it('AC-33: eval_too_many_cases is 422 and carries the limit', () => {
    // More confirmed cases than a run may hold.
    const e = tooManyCases(50);
    expect(e.code).toBe('eval_too_many_cases');
    expect(statusForErrorCode(e.code)).toBe(422);
    expect(e.details).toEqual({ limit: 50 });
  });

  it('AC-63: eval_run_not_comparable is 409', () => {
    // Different agents, an unusable run, or the same run twice.
    const e = runNotComparable();
    expect(e.code).toBe('eval_run_not_comparable');
    expect(statusForErrorCode(e.code)).toBe(409);
  });

  it('AC-02: not decided and missing agent are 409 with their own codes', () => {
    // The two reasons the card action is unavailable, also enforced by the server.
    const notDecided = findingNotDecided();
    const noAgent = findingAgentMissing();
    expect(notDecided.code).toBe('eval_finding_not_decided');
    expect(noAgent.code).toBe('eval_finding_agent_missing');
    expect(statusForErrorCode(notDecided.code)).toBe(409);
    expect(statusForErrorCode(noAgent.code)).toBe(409);
  });

  it('AC-51: a missing key is config_error naming only the provider', () => {
    // The text and details hold the provider and nothing else.
    const e = providerKeyMissing('openrouter');
    expect(e).toBeInstanceOf(ConfigError);
    expect(e.code).toBe('config_error');
    expect(e.details).toEqual({ provider: 'openrouter' });
    expect(e.message).toContain('openrouter');
  });

  it('every eval code has a status in the one map', () => {
    // Record<ErrorCode, number> forces it at compile time; this guards the exact values.
    const expected: Record<string, number> = {
      eval_finding_not_decided: 409,
      eval_finding_agent_missing: 409,
      eval_diff_unavailable: 409,
      eval_finding_not_in_diff: 409,
      eval_case_exists: 409,
      eval_no_confirmed_cases: 409,
      eval_case_not_confirmed: 409,
      eval_run_in_progress: 409,
      eval_run_not_comparable: 409,
      eval_diff_too_large: 422,
      eval_too_many_cases: 422,
    };
    for (const [code, status] of Object.entries(expected)) {
      expect(ERROR_STATUS).toHaveProperty(code, status);
    }
  });
});
