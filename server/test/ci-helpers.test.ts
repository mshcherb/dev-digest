// Covers:
// - CI_BRANCH is the fixed export branch devdigest/ci (AC-20)
// - parseRepoSlug turns "owner/name" into a RepoRef
// - parseRepoSlug rejects malformed slugs with an AppError of code validation_error
import { describe, expect, it } from 'vitest';
import { CI_BRANCH, parseRepoSlug } from '../src/modules/ci/domain/helpers.js';
import { AppError } from '../src/kernel/errors.js';

function catchError(fn: () => unknown): unknown {
  try {
    fn();
  } catch (err) {
    return err;
  }
  return undefined;
}

describe('CI_BRANCH', () => {
  it('AC-20: is exactly devdigest/ci', () => {
    expect(CI_BRANCH).toBe('devdigest/ci');
  });
});

describe('parseRepoSlug', () => {
  it('E-1: returns the owner and name of "owner/name" (source: CiExportInput.repo is "owner/name")', () => {
    expect(parseRepoSlug('o/n')).toEqual({ owner: 'o', name: 'n' });
  });

  it.each(['o', 'o/n/x', '', '/n', 'o/'])(
    'E-2: rejects %j with an AppError of code validation_error',
    (bad) => {
      const err = catchError(() => parseRepoSlug(bad));
      expect(err).toBeInstanceOf(AppError);
      expect((err as AppError).code).toBe('validation_error');
    },
  );
});
