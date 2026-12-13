import { z } from 'zod';

export const RepoQuery = z.object({ repo_id: z.string().uuid() });

export const FileQuery = z.object({ path: z.string().min(1).max(1024) });
