import { z } from 'zod';

/** `GET /eval-runs/:id?view=progress` leaves out the snapshot, diffs and PR texts; the default is the full run. */
export const RunViewQuery = z.object({ view: z.enum(['progress', 'full']).default('full') });

/** `GET /eval-runs/compare?old=&new=`: the server orders the two runs by start time, so the names are labels only. */
export const CompareQuery = z.object({ old: z.string().uuid(), new: z.string().uuid() });

export const OkResponse = z.object({ ok: z.literal(true) });
