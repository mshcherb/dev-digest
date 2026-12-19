import { AppError, ConfigError } from '../../../kernel/errors.js';

/**
 * Eval errors: fixed text, details limited to ids and limits. Never a diff, prompt, PR,
 * finding or provider text. HTTP statuses live in `src/http/error-status.ts`.
 */

export function findingNotDecided(): AppError {
  return new AppError(
    'eval_finding_not_decided',
    'Accept or dismiss the finding before turning it into an eval case.',
  );
}

export function findingAgentMissing(): AppError {
  return new AppError(
    'eval_finding_agent_missing',
    'The agent that produced this finding no longer exists, so an eval case cannot be attached to it.',
  );
}

export function diffUnavailable(): AppError {
  return new AppError(
    'eval_diff_unavailable',
    'No diff is available for the finding\'s file. Sync the repository and open the pull request again.',
  );
}

export function findingNotInDiff(): AppError {
  return new AppError(
    'eval_finding_not_in_diff',
    'The pull request has changed since the review: the finding\'s lines are no longer in the diff.',
  );
}

export function caseExists(caseId: string): AppError {
  return new AppError('eval_case_exists', 'An eval case for this finding already exists.', {
    case_id: caseId,
  });
}

export function noConfirmedCases(): AppError {
  return new AppError('eval_no_confirmed_cases', 'The agent has no confirmed eval case to run.');
}

export function caseNotConfirmed(caseId: string): AppError {
  return new AppError('eval_case_not_confirmed', 'Confirm the eval case before running it.', {
    case_id: caseId,
  });
}

export function runInProgress(runId: string): AppError {
  return new AppError('eval_run_in_progress', 'An eval run of this agent is already running.', {
    run_id: runId,
  });
}

export function runNotComparable(): AppError {
  return new AppError(
    'eval_run_not_comparable',
    'Only two different usable runs of the same agent can be compared.',
  );
}

export function diffTooLarge(limit: number): AppError {
  return new AppError('eval_diff_too_large', 'The diff of this file is too large for an eval case.', {
    limit,
  });
}

export function tooManyCases(limit: number): AppError {
  return new AppError('eval_too_many_cases', 'The agent has more confirmed eval cases than one run allows.', {
    limit,
  });
}

/** No API key for the agent's provider (500, existing `config_error`); the provider is named. */
export function providerKeyMissing(provider: string): ConfigError {
  return new ConfigError(`No API key is configured for provider "${provider}".`, { provider });
}
