import { z } from 'zod';
import { CiExportInput, CiFilesRequest, CiRunStatus } from '@devdigest/shared';

/**
 * The shared contract only knows `gha`; the route accepts any string so that another target answers
 * 400 `ci_target_unsupported` (AC-14) instead of a generic validation error.
 */
export const ExportBody = CiExportInput.extend({ target: z.string().default('gha') });
export const FilesBody = CiFilesRequest.extend({ target: z.string().default('gha') });

/** `GET /ci/installations?repo=owner/name` */
export const RepoQuery = z.object({ repo: z.string().min(1) });

/** `GET /ci/runs`: `since` is an ISO time, `agent` an agent id, `repo` is `owner/name`, `cursor` comes from the previous page. */
export const RunsQuery = z.object({
  since: z.string().datetime({ offset: true }).optional(),
  agent: z.string().uuid().optional(),
  repo: z.string().min(1).max(300).optional(),
  status: CiRunStatus.optional(),
  cursor: z.string().min(1).max(200).optional(),
});
