import { describe, it, expect } from 'vitest';
import { loadDiff, loadDiffWithSource } from '../src/modules/reviews/diff-loader.js';
import { taskLine } from '../src/modules/reviews/helpers.js';
import { FindingForEval, type DecidedFinding } from '../src/modules/reviews/application/finding-for-eval.js';

const pull = { id: 'pr-1', base: 'main', headSha: 'abc', number: 7, title: 'T', author: 'ann' } as never;
const repoRow = { owner: 'acme', name: 'web' };

const cloneDiff = {
  raw: 'diff --git a/a.ts b/a.ts\n--- a/a.ts\n+++ b/a.ts\n@@ -1 +1 @@\n-x\n+y',
  files: [{ path: 'a.ts', additions: 1, deletions: 1, hunks: [] }],
};

const storedFiles = [
  { path: 'a.ts', patch: '@@ -1 +1 @@\n-x\n+y' },
  { path: 'a.tsx', patch: '@@ -1 +1 @@\n-p\n+q' },
  { path: 'bin.png', patch: null },
];
const repo = { getPrFiles: async () => storedFiles } as never;

function runtime(diff: () => Promise<unknown>) {
  return { git: { diff } } as never;
}

describe('loadDiffWithSource', () => {
  it('AC-07: a clone diff with files is the clone source', async () => {
    const out = await loadDiffWithSource(runtime(async () => cloneDiff), repo, 'ws', pull, repoRow);
    expect(out.source).toBe('clone');
    expect(out.diff).toBe(cloneDiff);
  });

  it('AC-07: a throwing clone diff falls back to the stored patches', async () => {
    const rt = runtime(async () => {
      throw new Error('no clone');
    });
    const out = await loadDiffWithSource(rt, repo, 'ws', pull, repoRow);
    expect(out.source).toBe('stored_patches');
    // Both stored files are rebuilt; the file without a patch is skipped.
    expect(out.diff.files.map((f) => f.path)).toEqual(['a.ts', 'a.tsx']);
  });

  it('AC-07: an empty clone diff falls back to the stored patches', async () => {
    const out = await loadDiffWithSource(runtime(async () => ({ raw: '', files: [] })), repo, 'ws', pull, repoRow);
    expect(out.source).toBe('stored_patches');
    expect(out.diff.raw).toContain('diff --git a/a.tsx b/a.tsx');
  });

  it('AC-07: loadDiff returns the same diff as before, without the source', async () => {
    expect(await loadDiff(runtime(async () => cloneDiff), repo, 'ws', pull, repoRow)).toBe(cloneDiff);
    const failing = runtime(async () => {
      throw new Error('x');
    });
    const viaLoader = await loadDiff(failing, repo, 'ws', pull, repoRow);
    const viaSource = await loadDiffWithSource(failing, repo, 'ws', pull, repoRow);
    expect(viaLoader).toEqual(viaSource.diff);
  });
});

describe('prompt format and finding lookup', () => {
  it('AC-30: taskLine needs only number, title and author', () => {
    // Evals have no PR row: the three fields are enough and the text is the review's text.
    expect(taskLine({ number: 0, title: 'T', author: 'unknown' })).toContain('#0 "T" by unknown');
  });

  it('AC-90: the lookup hands both PR heads to the caller untouched', async () => {
    const found = {
      finding: { id: 'f' },
      agentId: null,
      pull: { headSha: 'new', lastReviewedSha: 'old' },
      repoFullName: 'acme/web',
    } as unknown as DecidedFinding;
    const seen: string[][] = [];
    const uc = new FindingForEval({
      reader: {
        find: async (w, f) => {
          seen.push([w, f]);
          return found;
        },
      },
    });
    expect(await uc.execute('ws', 'f1')).toBe(found);
    expect(seen).toEqual([['ws', 'f1']]);
  });
});
