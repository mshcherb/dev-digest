// Covers: the five CI error codes and their HTTP statuses (AC-90, AC-06, AC-17, AC-14, AC-25)
import { describe, expect, it } from 'vitest';
import { ERROR_STATUS, statusForErrorCode } from '../src/http/error-status.js';
import { AppError } from '../src/kernel/errors.js';

describe('CI error codes', () => {
  it('AC-90: ci_runner_bundle_missing answers 409', () => {
    // a missing runner build is a conflict with the server state, not a bad request
    expect(statusForErrorCode(new AppError('ci_runner_bundle_missing', 'x').code)).toBe(409);
  });

  it('AC-06: ci_provider_unsupported answers 400', () => {
    // a non-OpenRouter agent is refused as a bad request
    expect(ERROR_STATUS.ci_provider_unsupported).toBe(400);
  });

  it('AC-17: ci_workflow_invalid answers 422', () => {
    // a workflow that breaks a rule is an unprocessable entity
    expect(ERROR_STATUS.ci_workflow_invalid).toBe(422);
  });

  it('AC-14: ci_target_unsupported answers 400', () => {
    // only the GitHub Actions target exists; any other target is a bad request
    expect(ERROR_STATUS.ci_target_unsupported).toBe(400);
  });

  it('AC-25: github_permission_missing answers 400', () => {
    // a GitHub refusal because of PAT scopes is reported as a 400 with the PAT message
    expect(ERROR_STATUS.github_permission_missing).toBe(400);
  });
});
