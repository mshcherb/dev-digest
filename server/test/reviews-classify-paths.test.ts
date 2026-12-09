import { describe, it, expect } from 'vitest';
import { createReviewsModule } from '../src/modules/reviews/index.js';
import { buildSmartDiff } from '../src/modules/reviews/domain/smart-diff.js';

const PATHS = [
  'src/app.ts',
  'src/app.test.ts',
  'test/a.it.test.ts',
  'package.json',
  'pnpm-lock.yaml',
  'README.md',
  'docs/guide.md',
  'src/db/migrations/0001_x.sql',
  'Dockerfile',
  '.github/workflows/ci.yml',
];

/** The facade only needs the pure rule: build it without touching any dependency. */
function facade() {
  const stub = {} as never;
  return createReviewsModule({
    runtime: { db: stub } as never,
    agents: stub,
    repoIntel: stub,
    tokenizer: stub,
  }).facade;
}

describe('ReviewsFacade.classifyPaths', () => {
  it('AC-44: classifyPaths gives the same role as the Smart Diff grouping for every fixture path', () => {
    const plan = buildSmartDiff(
      PATHS.map((path) => ({ path, additions: 1, deletions: 0 })),
      [],
    );
    const grouped = new Map(plan.groups.flatMap((g) => g.files.map((f) => [f.path, g.role] as const)));
    const out = facade().classifyPaths(PATHS);
    expect(out.map((o) => o.path)).toEqual(PATHS);
    for (const { path, role } of out) expect(role).toBe(grouped.get(path));
  });

  it('AC-44: no paths, no entries', () => {
    expect(facade().classifyPaths([])).toEqual([]);
  });
});
