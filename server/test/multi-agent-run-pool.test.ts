import { describe, it, expect } from 'vitest';
import { runWithLimit } from '../src/modules/reviews/application/run-pool.js';

/** A worker whose calls wait until the test releases them one by one. */
function controllable() {
  const started: number[] = [];
  const gates = new Map<number, { resolve: () => void; reject: (e: Error) => void }>();
  let inFlight = 0;
  let maxInFlight = 0;
  const worker = (item: number) =>
    new Promise<number>((resolve, reject) => {
      started.push(item);
      inFlight++;
      maxInFlight = Math.max(maxInFlight, inFlight);
      gates.set(item, {
        resolve: () => {
          inFlight--;
          resolve(item);
        },
        reject: (e) => {
          inFlight--;
          reject(e);
        },
      });
    });
  return { worker, started, gates, max: () => maxInFlight };
}

const tick = () => new Promise((r) => setTimeout(r, 0));

describe('runWithLimit', () => {
  it('AC-06: 8 items, controllable fake worker, max observed concurrency 4, all 8 end', async () => {
    const c = controllable();
    const done = runWithLimit([0, 1, 2, 3, 4, 5, 6, 7], 4, c.worker);
    await tick();
    // only four items start before any ends
    expect(c.started).toEqual([0, 1, 2, 3]);
    for (let i = 0; i < 8; i++) {
      await tick();
      c.gates.get(i)!.resolve();
    }
    const results = await done;
    // all eight items ended
    expect(results.map((r) => r.status)).toEqual(Array(8).fill('fulfilled'));
    // never more than four ran at once
    expect(c.max()).toBe(4);
  });

  it('AC-06: next starts when the earliest ends', async () => {
    const c = controllable();
    const done = runWithLimit([0, 1, 2, 3, 4, 5], 4, c.worker);
    await tick();
    c.gates.get(2)!.resolve();
    await tick();
    // item 4 (next in input order) starts as soon as item 2 ends
    expect(c.started).toEqual([0, 1, 2, 3, 4]);
    for (const i of [0, 1, 3, 4, 5]) {
      await tick();
      c.gates.get(i)!.resolve();
    }
    await done;
  });

  it('AC-07: one rejecting worker, the other 7 fulfil', async () => {
    const results = await runWithLimit([0, 1, 2, 3, 4, 5, 6, 7], 4, async (i) => {
      if (i === 3) throw new Error('boom');
      return i;
    });
    // exactly the failing item is rejected
    expect(results.map((r) => r.status)).toEqual([
      'fulfilled', 'fulfilled', 'fulfilled', 'rejected', 'fulfilled', 'fulfilled', 'fulfilled', 'fulfilled',
    ]);
    // the rejection reason is kept
    expect((results[3] as PromiseRejectedResult).reason).toEqual(new Error('boom'));
  });

  it('NFR-02: an empty list resolves at once', async () => {
    // nothing to run gives no results
    expect(await runWithLimit([], 4, async () => 1)).toEqual([]);
  });
});
