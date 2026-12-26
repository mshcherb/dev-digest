import { describe, it, expect } from 'vitest';
import { InMemoryRunStartTracker } from '../src/modules/reviews/infrastructure/in-memory-run-start.tracker.js';

describe('InMemoryRunStartTracker', () => {
  it('AC-13: a run with no start time is queued, a started one reports its start', () => {
    const tracker = new InMemoryRunStartTracker();
    // before the executor starts a run there is no start time (derived state: queued)
    expect(tracker.startedAt('run-1')).toBeUndefined();
    tracker.markStarted('run-1', 1_700_000_000_000);
    // the recorded start is returned as given
    expect(tracker.startedAt('run-1')).toBe(1_700_000_000_000);
  });

  it('AC-13: forgetting a run drops only that run', () => {
    const tracker = new InMemoryRunStartTracker();
    tracker.markStarted('run-1', 1);
    tracker.markStarted('run-2', 2);
    tracker.forget('run-1');
    // the ended run is gone
    expect(tracker.startedAt('run-1')).toBeUndefined();
    // the other run keeps its start
    expect(tracker.startedAt('run-2')).toBe(2);
  });

  it('AC-13: two tracker instances do not share state', () => {
    const a = new InMemoryRunStartTracker();
    const b = new InMemoryRunStartTracker();
    a.markStarted('run-1', 5);
    // each module instance owns its own map
    expect(b.startedAt('run-1')).toBeUndefined();
  });
});
