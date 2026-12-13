import { describe, it, expect } from 'vitest';
import { AppError, ConfigError, ValidationError } from '../src/kernel/errors.js';
import { statusForErrorCode } from '../src/http/error-status.js';
import {
  briefGenerationFailed,
  briefInProgress,
  noChangedFiles,
  providerKeyMissing,
} from '../src/modules/brief/domain/errors.js';

describe('brief domain errors', () => {
  it('AC-81: brief_in_progress maps to 409', () => {
    const err = briefInProgress();
    expect(err).toBeInstanceOf(AppError);
    expect(err.code).toBe('brief_in_progress');
    expect(statusForErrorCode(err.code)).toBe(409);
  });

  it('AC-77: brief_generation_failed maps to 502 with details.cause', () => {
    for (const cause of ['timeout', 'provider_error', 'invalid_answer'] as const) {
      const err = briefGenerationFailed(cause);
      expect(err.code).toBe('brief_generation_failed');
      expect(err.details).toEqual({ cause });
      expect(statusForErrorCode(err.code)).toBe(502);
    }
  });

  it('AC-78: an invalid answer is reported as the invalid_answer cause', () => {
    expect(briefGenerationFailed('invalid_answer').details).toEqual({ cause: 'invalid_answer' });
  });

  it('AC-75: config error names the provider', () => {
    const err = providerKeyMissing('openrouter');
    expect(err).toBeInstanceOf(ConfigError);
    expect(err.code).toBe('config_error');
    expect(err.message).toContain('openrouter');
    expect(err.details).toEqual({ provider: 'openrouter' });
    expect(statusForErrorCode(err.code)).toBe(500);
  });

  it('AC-80: no changed files is validation_error (422)', () => {
    const err = noChangedFiles();
    expect(err).toBeInstanceOf(ValidationError);
    expect(err.code).toBe('validation_error');
    expect(statusForErrorCode(err.code)).toBe(422);
  });
});
