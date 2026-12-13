import type { Timer } from '../../src/modules/brief/application/ports.js';

interface Pending {
  due: number;
  resolve: (elapsed: boolean) => void;
  settled: boolean;
}

/**
 * A virtual-time `Timer`. Nothing fires until `advance`. `waitForPending(n)`
 * resolves once `n` timers are registered and not yet settled, so a test never
 * advances before the deadline or backoff timer it wants to fire exists.
 */
export class ManualTimer implements Timer {
  private now = 0;
  private readonly pending: Pending[] = [];
  private waiters: { n: number; resolve: () => void }[] = [];
  /** Every `ms` ever registered, in order. */
  readonly registered: number[] = [];

  after(ms: number, signal?: AbortSignal): Promise<boolean> {
    return new Promise<boolean>((resolve) => {
      if (signal?.aborted) return resolve(false);
      const entry: Pending = {
        due: this.now + ms,
        settled: false,
        resolve: (elapsed) => {
          if (entry.settled) return;
          entry.settled = true;
          resolve(elapsed);
        },
      };
      this.pending.push(entry);
      this.registered.push(ms);
      signal?.addEventListener('abort', () => entry.resolve(false), { once: true });
      this.notify();
    });
  }

  /** Number of timers registered and neither fired nor cancelled. */
  get pendingCount(): number {
    return this.pending.filter((p) => !p.settled).length;
  }

  waitForPending(n: number): Promise<void> {
    if (this.pendingCount >= n) return Promise.resolve();
    return new Promise<void>((resolve) => this.waiters.push({ n, resolve }));
  }

  /** Moves virtual time forward and fires every timer that became due; lets promise chains settle. */
  async advance(ms: number): Promise<void> {
    this.now += ms;
    for (const p of this.pending) if (!p.settled && p.due <= this.now) p.resolve(true);
    for (let i = 0; i < 20; i++) await Promise.resolve();
    await new Promise<void>((r) => setImmediate(r));
  }

  private notify(): void {
    const count = this.pendingCount;
    this.waiters = this.waiters.filter((w) => {
      if (count < w.n) return true;
      w.resolve();
      return false;
    });
  }
}
