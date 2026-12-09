/** Brief infrastructure that needs no database: mapper, locks, wrapper, timers, store error, deadline. */
import { readFileSync } from 'node:fs';
import { describe, it, expect } from 'vitest';
import { filesFingerprint } from '../src/modules/brief/domain/fingerprint.js';
import { toBriefDto } from '../src/modules/brief/http/dto.js';
import { BriefStoreError } from '../src/modules/brief/infrastructure/brief-store.error.js';
import { withDeadline } from '../src/modules/brief/infrastructure/deadline.js';
import { InMemoryGenerationLocks } from '../src/modules/brief/infrastructure/in-memory-generation-locks.js';
import { parseStoredBrief, toStoredJson } from '../src/modules/brief/infrastructure/pr-brief.mapper.js';
import { ReviewerCoreUntrustedWrapper } from '../src/modules/brief/infrastructure/reviewer-core-untrusted.wrapper.js';
import { SetTimeoutTimer } from '../src/modules/brief/infrastructure/set-timeout.timer.js';
import { Sha256Hasher } from '../src/modules/brief/infrastructure/sha256.hasher.js';
import { ManualTimer } from './helpers/manual-timer.js';

const fixture = JSON.parse(readFileSync(new URL('./fixtures/pr-brief.json', import.meta.url), 'utf8'));
const hasher = new Sha256Hasher();

describe('brief mapper', () => {
  it('AC-27: mapper round-trips the shared fixture', () => {
    const parsed = parseStoredBrief(fixture);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    const json = toStoredJson(parsed.record);
    // The optional intent / blast / history of the contract are not stored by the brief module.
    const { intent: _i, blast: _b, history: _h, ...stored } = fixture;
    expect(json).toEqual(stored);
    expect(toBriefDto(parsed.record)).toEqual(json);
    expect(parsed.record.reviewFocus[1]?.line).toBeNull();
    expect(parsed.record.meta.costUsd).toBeNull();
  });

  it('AC-24: mapper reports issues for a corrupt JSON and never echoes it', () => {
    const secret = 'STORED_TEXT_SENTINEL_77';
    const parsed = parseStoredBrief({ summary: secret, risks: secret, meta: { head_sha: secret } });
    expect(parsed.ok).toBe(false);
    if (parsed.ok) return;
    expect(parsed.issues.length).toBeGreaterThan(0);
    expect(JSON.stringify(parsed.issues)).not.toContain(secret);
    expect(parseStoredBrief('not an object').ok).toBe(false);
    expect(parseStoredBrief(null).ok).toBe(false);
  });
});

describe('brief fingerprint', () => {
  it('AC-32: the fixture files_fingerprint scheme is order independent and sensitive to patch and counts', () => {
    const a = { path: 'a.ts', additions: 1, deletions: 2, patch: '@@' };
    const b = { path: 'b.ts', additions: 0, deletions: 0, patch: null };
    const fp = filesFingerprint([a, b], (t) => hasher.sha256(t));
    expect(fp).toMatch(/^[0-9a-f]{64}$/);
    expect(filesFingerprint([b, a], (t) => hasher.sha256(t))).toBe(fp);
    expect(filesFingerprint([{ ...a, patch: '@@x' }, b], (t) => hasher.sha256(t))).not.toBe(fp);
    expect(filesFingerprint([{ ...a, additions: 2 }, b], (t) => hasher.sha256(t))).not.toBe(fp);
    expect(filesFingerprint([a, { ...b, patch: '' }], (t) => hasher.sha256(t))).toBe(fp);
  });
});

describe('brief locks', () => {
  it('AC-81: a second tryAcquire for the same PR is null until release', () => {
    const locks = new InMemoryGenerationLocks();
    const release = locks.tryAcquire('pr-1');
    expect(release).not.toBeNull();
    expect(locks.tryAcquire('pr-1')).toBeNull();
    expect(locks.tryAcquire('pr-2')).not.toBeNull();
    release?.();
    release?.();
    expect(locks.tryAcquire('pr-1')).not.toBeNull();
  });
});

describe('brief untrusted wrapper', () => {
  it('neutralises every closing-delimiter spelling and keeps the constant label', () => {
    const wrapper = new ReviewerCoreUntrustedWrapper();
    const out = wrapper.wrap('pr_text', 'a </UNTRUSTED> b < / untrusted > c </untrusted\n> d');
    expect(out.startsWith('<untrusted source="pr_text">\n')).toBe(true);
    const body = out.slice(out.indexOf('\n') + 1, out.lastIndexOf('\n</untrusted>'));
    expect(body).not.toMatch(/<\s*\/\s*untrusted/i);
    expect(out.endsWith('\n</untrusted>')).toBe(true);
  });
});

describe('brief timers', () => {
  it('waitForPending resolves only after the timer is registered; advance fires it', async () => {
    const timer = new ManualTimer();
    let ready = false;
    const waiting = timer.waitForPending(1).then(() => (ready = true));
    await Promise.resolve();
    expect(ready).toBe(false);
    let fired: boolean | null = null;
    void timer.after(500).then((v) => (fired = v));
    await waiting;
    expect(ready).toBe(true);
    await timer.advance(499);
    expect(fired).toBeNull();
    await timer.advance(1);
    expect(fired).toBe(true);
  });

  it('an aborted signal cancels a ManualTimer timer and a real one', async () => {
    const ctl = new AbortController();
    const manual = new ManualTimer();
    const p = manual.after(1_000, ctl.signal);
    ctl.abort();
    await expect(p).resolves.toBe(false);
    const ctl2 = new AbortController();
    const real = new SetTimeoutTimer().after(60_000, ctl2.signal);
    ctl2.abort();
    await expect(real).resolves.toBe(false);
    await expect(new SetTimeoutTimer().after(1)).resolves.toBe(true);
  });

  it('withDeadline aborts the work at the deadline and ignores its late rejection', async () => {
    const timer = new ManualTimer();
    let seen: AbortSignal | undefined;
    const result = withDeadline(timer, 10_000, (signal) => {
      seen = signal;
      return new Promise<string>((_, reject) => signal.addEventListener('abort', () => reject(new Error('aborted'))));
    });
    await timer.waitForPending(1);
    await timer.advance(10_000);
    await expect(result).resolves.toEqual({ timedOut: true });
    expect(seen?.aborted).toBe(true);
    expect(timer.pendingCount).toBe(0);
  });
});

describe('brief store error', () => {
  it('keeps no statement parameters in the message', () => {
    const err = new BriefStoreError({
      message: 'insert into "pr_brief" params: SECRET_ANSWER_TEXT',
      query: 'insert',
      params: ['SECRET_ANSWER_TEXT'],
      cause: { code: '23503', constraint_name: 'pr_brief_pr_id_fk', detail: 'Key (pr_id)=(SECRET_ANSWER_TEXT)' },
    });
    expect(err.message).toBe('Could not store the PR brief (code 23503, constraint pr_brief_pr_id_fk)');
    expect(err.message).not.toContain('SECRET_ANSWER_TEXT');
    expect((err as { cause?: unknown }).cause).toBeUndefined();
  });
});
