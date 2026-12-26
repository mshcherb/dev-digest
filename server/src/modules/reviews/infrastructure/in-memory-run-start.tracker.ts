import type { RunStartTracker } from '../application/ports.js';

/** One instance per module: the executor writes it, the read side derives `queued` from it. */
export class InMemoryRunStartTracker implements RunStartTracker {
  private readonly started = new Map<string, number>();

  markStarted(runId: string, atMs: number): void {
    this.started.set(runId, atMs);
  }

  startedAt(runId: string): number | undefined {
    return this.started.get(runId);
  }

  forget(runId: string): void {
    this.started.delete(runId);
  }
}
