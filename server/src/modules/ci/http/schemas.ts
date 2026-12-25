import { z } from 'zod';
import { CiExportInput, CiFilesRequest } from '@devdigest/shared';

/**
 * The shared contract only knows `gha`; the route accepts any string so that another target answers
 * 400 `ci_target_unsupported` (AC-14) instead of a generic validation error.
 */
export const ExportBody = CiExportInput.extend({ target: z.string().default('gha') });
export const FilesBody = CiFilesRequest.extend({ target: z.string().default('gha') });

/** `GET /ci/installations?repo=owner/name` */
export const RepoQuery = z.object({ repo: z.string().min(1) });
