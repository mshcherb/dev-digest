import type { Timer } from '../application/ports.js';

export type Deadline<T> = { timedOut: false; value: T } | { timedOut: true };

const NEVER: Promise<never> = new Promise<never>(() => undefined);

/**
 * Runs `work` against a hard deadline. On the deadline the signal passed to
 * `work` aborts and whatever `work` settles with later is ignored (its
 * rejection is swallowed so it cannot surface as an unhandled rejection).
 * The deadline timer is cleared as soon as the race is decided.
 */
export async function withDeadline<T>(
  timer: Timer,
  ms: number,
  work: (signal: AbortSignal) => Promise<T>,
): Promise<Deadline<T>> {
  const abort = new AbortController();
  const settled = new AbortController();
  const running = work(abort.signal);
  running.catch(() => undefined);
  const deadline = timer
    .after(ms, settled.signal)
    .then((elapsed): Promise<Deadline<T>> => (elapsed ? Promise.resolve({ timedOut: true }) : NEVER));
  try {
    const result = await Promise.race([
      running.then((value): Deadline<T> => ({ timedOut: false, value })),
      deadline,
    ]);
    if (result.timedOut) abort.abort();
    return result;
  } finally {
    settled.abort();
  }
}
