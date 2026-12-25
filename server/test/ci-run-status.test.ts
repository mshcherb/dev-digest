/** Derived CI run status, the keyset cursor, the trace log lines the read side parses, and the list use case (AC-54, AC-77, AC-80, AC-94, AC-107). */
import { describe, expect, it } from 'vitest';
import { deriveCiRunStatus } from '../src/modules/ci/domain/ci-run-status.js';
import { decodeCiRunCursor, encodeCiRunCursor } from '../src/modules/ci/domain/ci-run-cursor.js';
import {
  DIGEST_MATCHED_MSG,
  DIGEST_UNAVAILABLE_MSG,
  digestStatusFrom,
  parseSeverityCounts,
  severityCountsMsg,
} from '../src/modules/ci/domain/ci-trace-log.js';
import { ListCiRuns } from '../src/modules/ci/application/list-ci-runs.js';
import { GetCiRun } from '../src/modules/ci/application/get-ci-run.js';
import type { CiRunsQuery, CiRunsReadModel } from '../src/modules/ci/application/ports.js';

describe('deriveCiRunStatus', () => {
  it('AC-54: a done run with at least one finding is succeeded', () => {
    // one finding is enough
    expect(deriveCiRunStatus('done', 1)).toBe('succeeded');
  });

  it('AC-54: a done run with no findings is no_findings', () => {
    // zero, and an unknown count, are both "no findings"
    expect([deriveCiRunStatus('done', 0), deriveCiRunStatus('done', null)]).toEqual(['no_findings', 'no_findings']);
  });

  it('AC-54: a failed run is failed whatever its findings count says', () => {
    // the count of a failed run does not matter
    expect([deriveCiRunStatus('failed', null), deriveCiRunStatus('failed', 3)]).toEqual(['failed', 'failed']);
  });
});

describe('CI run cursor', () => {
  const cursor = { ranAt: '2026-12-25T10:00:00.123456Z', id: '3f2b8c1e-9d4a-4e6f-8a1b-2c3d4e5f6a7b' };

  it('AC-107: a cursor survives a round trip and is URL safe', () => {
    const text = encodeCiRunCursor(cursor);
    // no characters that need escaping in a query string
    expect(text).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(decodeCiRunCursor(text)).toEqual(cursor);
  });

  it('AC-107: text that is not a cursor decodes to null', () => {
    // garbage, a wrong shape and a valid base64 of the wrong content
    expect([
      decodeCiRunCursor('%%%'),
      decodeCiRunCursor(''),
      decodeCiRunCursor(encodeCiRunCursor({ ...cursor, id: 'not-a-uuid' })),
      decodeCiRunCursor(btoa('2026-12-25|x|y')),
    ]).toEqual([null, null, null, null]);
  });
});

describe('CI trace log lines', () => {
  it('AC-94: the severity counts are read back from the line the trace mapper writes', () => {
    const line = severityCountsMsg({ critical: 2, warning: 0, suggestion: 5 });
    // other lines are ignored
    expect(parseSeverityCounts(['Runner 1 reported 7 finding(s)', line])).toEqual({ critical: 2, warning: 0, suggestion: 5 });
  });

  it('AC-94: a log without the line has zero counts', () => {
    // an older trace or a failed run
    expect(parseSeverityCounts(['x'])).toEqual({ critical: 0, warning: 0, suggestion: 0 });
  });

  it('AC-59: the digest status follows the log line', () => {
    // matched only for the exact line
    expect([digestStatusFrom([DIGEST_MATCHED_MSG]), digestStatusFrom([DIGEST_UNAVAILABLE_MSG]), digestStatusFrom([])]).toEqual([
      'matched',
      'unavailable',
      'unavailable',
    ]);
  });
});

describe('ListCiRuns and GetCiRun', () => {
  const seen: CiRunsQuery[] = [];
  const runs: CiRunsReadModel = {
    list: async (_ws, q) => {
      seen.push(q);
      return { rows: [], next: { ranAt: '2026-12-25T10:00:00.000000Z', id: '3f2b8c1e-9d4a-4e6f-8a1b-2c3d4e5f6a7b' } };
    },
    detail: async () => null,
  };
  const agents = { get: async (_ws: string, id: string) => (id === 'mine' ? ({ id } as never) : null) };

  it('AC-80: the next cursor of the read model is handed out as an opaque string', async () => {
    const page = await new ListCiRuns({ agents, runs }).execute('ws', {});
    // it decodes back to the read model's key
    expect(decodeCiRunCursor(page.nextCursor!)).toEqual({ ranAt: '2026-12-25T10:00:00.000000Z', id: '3f2b8c1e-9d4a-4e6f-8a1b-2c3d4e5f6a7b' });
  });

  it('AC-107: an invalid cursor is a validation error and reads nothing', async () => {
    seen.length = 0;
    // the code, not a status
    await expect(new ListCiRuns({ agents, runs }).execute('ws', { cursor: 'junk' })).rejects.toMatchObject({ code: 'validation_error' });
    expect(seen).toHaveLength(0);
  });

  it('AC-77: an agent filter of another workspace is not found', async () => {
    await expect(new ListCiRuns({ agents, runs }).execute('ws', { agentId: 'theirs' })).rejects.toMatchObject({ code: 'not_found' });
  });

  it('AC-77: an unknown run is not found', async () => {
    await expect(new GetCiRun({ runs }).execute('ws', 'x')).rejects.toMatchObject({ code: 'not_found' });
  });
});
