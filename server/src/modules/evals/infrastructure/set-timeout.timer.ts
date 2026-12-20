import type { Timer } from '../application/ports.js';

/**
 * `setTimeout` behind the Timer port; an aborted signal clears the timer.
 * A small copy of the brief's timer: another module's internals are not imported.
 */
export class SetTimeoutTimer implements Timer {
  after(ms: number, signal?: AbortSignal): Promise<boolean> {
    return new Promise<boolean>((resolve) => {
      if (signal?.aborted) return resolve(false);
      const onAbort = (): void => {
        clearTimeout(handle);
        resolve(false);
      };
      const handle = setTimeout(() => {
        signal?.removeEventListener('abort', onAbort);
        resolve(true);
      }, ms);
      signal?.addEventListener('abort', onAbort, { once: true });
    });
  }
}
