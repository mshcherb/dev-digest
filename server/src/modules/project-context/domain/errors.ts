import { AppError, NotFoundError, ValidationError } from '../../../kernel/errors.js';

export function repoNotCloned(message = 'The repository is not cloned yet'): AppError {
  return new AppError('repo_not_cloned', message);
}

export function cloneUnreadable(message = 'The repository clone cannot be read'): AppError {
  return new AppError('repo_clone_unreadable', message);
}

export function documentNotFound(message = 'Document not found'): AppError {
  return new NotFoundError(message);
}

export function invalidAttachments(paths: readonly string[]): AppError {
  return new ValidationError('Some documents cannot be attached', { paths: [...paths] });
}
