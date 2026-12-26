import { describe, it, expect } from 'vitest';
import type { readFileSync } from 'node:fs';
import { resolvePrContext, resolveIdentity } from './context.js';

const EVENT = JSON.stringify({
  pull_request: { number: 12, title: 'T', body: 'B', head: { sha: 'headsha123', repo: { fork: false } } },
});
const readEvent = ((() => EVENT) as unknown) as typeof readFileSync;

const ENV = {
  GITHUB_REPOSITORY: 'acme/widgets',
  GITHUB_EVENT_PATH: '/event.json',
  GITHUB_REPOSITORY_ID: '4242',
  GITHUB_RUN_ID: '9001',
  GITHUB_RUN_ATTEMPT: '3',
};

describe('CI identity (AC-28)', () => {
  it('AC-28: reads repo id, run id, attempt and the PR head sha', () => {
    const ctx = resolvePrContext(ENV, readEvent);
    // Expected: numeric ids parsed, head sha taken from the event payload, PR number from the event.
    expect(ctx).toMatchObject({
      owner: 'acme',
      repo: 'widgets',
      prNumber: 12,
      repoId: 4242,
      runId: 9001,
      runAttempt: 3,
      headSha: 'headsha123',
    });
  });

  it('AC-28: missing or malformed ids become null instead of throwing', () => {
    const ctx = resolvePrContext({ ...ENV, GITHUB_REPOSITORY_ID: 'abc', GITHUB_RUN_ID: undefined, GITHUB_RUN_ATTEMPT: '0' }, readEvent);
    expect(ctx.repoId).toBeNull();
    expect(ctx.runId).toBeNull();
    expect(ctx.runAttempt).toBeNull();
  });

  it('AC-29: resolveIdentity never throws on a broken context', () => {
    const id = resolveIdentity({}, (() => {
      throw new Error('no file');
    }) as unknown as typeof readFileSync);
    // Expected: everything unresolved is null / empty, so the failure artifact can still be built.
    expect(id).toEqual({ repo: '', repoId: null, prNumber: null, headSha: null, runId: null, runAttempt: null });
  });
});
