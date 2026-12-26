import { describe, it, expect } from 'vitest';
import { estimateFor } from '../src/modules/reviews/domain/run-estimate.js';

describe('run estimate', () => {
  it('AC-32: no runs gives no estimate', () => {
    // an agent without counted runs has no entry
    expect(estimateFor([])).toBeNull();
  });

  it('AC-32: mean duration over all runs, mean cost over the runs with a known cost', () => {
    const runs = [
      { durationMs: 1_000, costUsd: 0.2 },
      { durationMs: 2_000, costUsd: null },
      { durationMs: 3_000, costUsd: 0.4 },
    ];
    // time over all 3 runs, cost over the 2 with a cost
    expect(estimateFor(runs)).toEqual({ estDurationMs: 2_000, estCostUsd: expect.closeTo(0.3, 10), runsCounted: 3 });
  });

  it('AC-32: the cost is null when no run has a known cost', () => {
    // "cost unknown": null, while the time is still estimated
    expect(estimateFor([{ durationMs: 1_500, costUsd: null }])).toEqual({
      estDurationMs: 1_500,
      estCostUsd: null,
      runsCounted: 1,
    });
  });

  it('AC-64: the duration mean is rounded to whole milliseconds', () => {
    // the contract wants an integer
    expect(estimateFor([{ durationMs: 1, costUsd: null }, { durationMs: 2, costUsd: null }])?.estDurationMs).toBe(2);
  });
});
