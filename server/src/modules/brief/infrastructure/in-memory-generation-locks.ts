import type { GenerationLocks } from '../application/ports.js';

/** One generation per PR at a time in this process (one API instance per DB is assumed). */
export class InMemoryGenerationLocks implements GenerationLocks {
  private readonly held = new Set<string>();

  tryAcquire(prId: string): (() => void) | null {
    if (this.held.has(prId)) return null;
    this.held.add(prId);
    let released = false;
    return () => {
      if (released) return;
      released = true;
      this.held.delete(prId);
    };
  }
}
