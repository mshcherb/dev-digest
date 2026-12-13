import { AppError, ConfigError, ValidationError } from '../../../kernel/errors.js';

export type BriefFailureCause = 'timeout' | 'provider_error' | 'invalid_answer';

/** Another generation for the same PR is running (409). */
export function briefInProgress(): AppError {
  return new AppError(
    'brief_in_progress',
    'A brief for this pull request is already being generated. Wait for it to finish.',
  );
}

/** The model call failed, timed out or answered something unusable (502). */
export function briefGenerationFailed(cause: BriefFailureCause): AppError {
  return new AppError('brief_generation_failed', 'Could not generate the brief. Try again.', {
    cause,
  });
}

/** The PR has no stored changed files: nothing to brief (422). */
export function noChangedFiles(): ValidationError {
  return new ValidationError('This pull request has no changed files to brief.');
}

/** No API key for the provider of the Risk Brief setting (500); the provider is named. */
export function providerKeyMissing(provider: string): ConfigError {
  return new ConfigError(`No API key is configured for provider "${provider}".`, { provider });
}
