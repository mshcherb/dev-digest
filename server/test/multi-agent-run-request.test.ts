import { describe, it, expect } from 'vitest';
import { parseRunMode, isUuidShape } from '../src/modules/reviews/domain/run-request.js';
import { MAX_AGENTS_PER_RUN, MAX_PARALLEL_AGENTS } from '../src/modules/reviews/domain/constants.js';
import { AppError } from '../src/kernel/errors.js';

const ID_A = '11111111-1111-4111-8111-111111111111';
const ID_B = '22222222-2222-4222-8222-222222222222';

function codeOf(fn: () => unknown): string | undefined {
  try {
    fn();
  } catch (err) {
    return err instanceof AppError ? err.code : 'other';
  }
  return undefined;
}

describe('parseRunMode', () => {
  it('AC-02: a single agentId keeps the single mode', () => {
    // the existing single-agent request is unchanged
    expect(parseRunMode({ agentId: ID_A })).toEqual({ kind: 'single', agentId: ID_A });
  });

  it('AC-02: all:true keeps the all mode', () => {
    // the existing "all enabled agents" request is unchanged
    expect(parseRunMode({ all: true })).toEqual({ kind: 'all' });
  });

  it('AC-02: 1 to 8 distinct ids give the multi mode, in request order', () => {
    // the ids keep the order of the request, which is the column order
    expect(parseRunMode({ agentIds: [ID_B, ID_A] })).toEqual({ kind: 'multi', agentIds: [ID_B, ID_A] });
  });

  it('NFR-02: exactly 8 ids are accepted and 9 are refused', () => {
    const ids = (n: number) => Array.from({ length: n }, (_, i) => `id-${i}`);
    // the limit of 8 is inclusive
    expect(parseRunMode({ agentIds: ids(8) }).kind).toBe('multi');
    // one over the limit is an invalid request
    expect(codeOf(() => parseRunMode({ agentIds: ids(9) }))).toBe('invalid_run_request');
    // the constants are the spec numbers
    expect([MAX_AGENTS_PER_RUN, MAX_PARALLEL_AGENTS]).toEqual([8, 4]);
  });

  it('AC-02: an empty agentIds list is an invalid request', () => {
    // nothing to run
    expect(codeOf(() => parseRunMode({ agentIds: [] }))).toBe('invalid_run_request');
  });

  it('AC-02: a duplicate id is an invalid request', () => {
    // the same agent twice would create two identical columns
    expect(codeOf(() => parseRunMode({ agentIds: [ID_A, ID_A] }))).toBe('invalid_run_request');
  });

  it('AC-02: agentIds next to agentId or all is invalid, whatever the value', () => {
    // a present agentId is a mixed request
    expect(codeOf(() => parseRunMode({ agentIds: [ID_A], agentId: ID_B }))).toBe('invalid_run_request');
    // all:false is still a present field
    expect(codeOf(() => parseRunMode({ agentIds: [ID_A], all: false }))).toBe('invalid_run_request');
    // all:true is a mixed request too
    expect(codeOf(() => parseRunMode({ agentIds: [ID_A], all: true }))).toBe('invalid_run_request');
  });

  it('AC-02: a body with none of the three fields is invalid', () => {
    // an empty body names no agent
    expect(codeOf(() => parseRunMode({}))).toBe('invalid_run_request');
    // all:false alone names no agent either
    expect(codeOf(() => parseRunMode({ all: false }))).toBe('invalid_run_request');
  });
});

describe('isUuidShape', () => {
  it('AC-03: accepts a uuid and refuses other text', () => {
    // a uuid passes the shape check
    expect(isUuidShape(ID_A)).toBe(true);
    // free text is refused before any lookup
    expect(isUuidShape('not-a-uuid')).toBe(false);
  });
});
