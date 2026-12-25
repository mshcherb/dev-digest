import type { ErrorCode } from '../kernel/errors.js';

/**
 * The ONE place an error code becomes an HTTP status. Used by the global error
 * handler in `app.ts`. `Record<ErrorCode, number>` makes a new code without a
 * status a compile error.
 */
export const ERROR_STATUS: Record<ErrorCode, number> = {
  not_found: 404,
  validation_error: 422,
  bad_request: 400,
  payload_too_large: 413,
  rate_limited: 429,
  external_service_error: 502,
  config_error: 500,
  invalid_repo_url: 400,
  invalid_run_request: 400,
  invalid_action: 400,
  github_unavailable: 400,
  github_comment_failed: 400,
  skill_not_found: 404,
  skill_name_taken: 409,
  skill_import_invalid: 400,
  skill_import_no_markdown: 400,
  skill_import_too_large: 400,
  repo_not_cloned: 409,
  repo_clone_unreadable: 409,
  conventions_no_samples: 409,
  conventions_none_verified: 422,
  conventions_extraction_failed: 502,
  conventions_none_accepted: 409,
  convention_not_found: 404,
  intent_extraction_failed: 502,
  brief_in_progress: 409,
  brief_generation_failed: 502,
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
  agent_version_conflict: 409,
  ci_runner_bundle_missing: 409,
  ci_provider_unsupported: 400,
  ci_workflow_invalid: 422,
  ci_target_unsupported: 400,
  github_permission_missing: 400,
};

/** Status for an `AppError` code; an unmapped code falls back to 400. */
export function statusForErrorCode(code: string): number {
  return Object.hasOwn(ERROR_STATUS, code) ? ERROR_STATUS[code as ErrorCode] : 400;
}

/**
 * Code for a 4xx that is not an `AppError` (Fastify body parsing and limits,
 * rate limit). Other 4xx statuses are `bad_request`.
 */
export function codeForClientStatus(status: number): ErrorCode {
  if (status === ERROR_STATUS.payload_too_large) return 'payload_too_large';
  if (status === ERROR_STATUS.rate_limited) return 'rate_limited';
  return 'bad_request';
}
