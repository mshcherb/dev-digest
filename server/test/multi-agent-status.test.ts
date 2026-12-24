import { describe, it, expect } from 'vitest';
import {
  columnStatus,
  liveDurationMs,
  multiRunStatus,
  runTotals,
  type ColumnStatus,
} from '../src/modules/reviews/domain/multi-agent-status.js';
import { attributionName, buildAttribution } from '../src/modules/reviews/domain/attribution.js';

describe('column status', () => {
  it('AC-13: a stored running run the executor has not started is queued', () => {
    // not started yet: derived as queued although the stored status is running
    expect(columnStatus('running', undefined)).toBe('queued');
  });

  it('AC-13: a started running run stays running, including a start at time 0', () => {
    // started runs are running
    expect(columnStatus('running', 1_000)).toBe('running');
    // a start time of 0 is still a start time
    expect(columnStatus('running', 0)).toBe('running');
  });

  it('AC-13: ended statuses pass through, even without a start time', () => {
    // ended runs keep their stored status
    expect(['done', 'failed', 'cancelled'].map((s) => columnStatus(s, undefined))).toEqual([
      'done',
      'failed',
      'cancelled',
    ]);
  });

  it('AC-13: a missing or unknown stored status counts as failed', () => {
    // a run that never reported an end is failed
    expect([columnStatus(null, undefined), columnStatus('weird', 5)]).toEqual(['failed', 'failed']);
  });
});

describe('multi-agent run status', () => {
  const cases: [string, ColumnStatus[], string][] = [
    ['any running run keeps the run running', ['done', 'running', 'failed'], 'running'],
    ['any queued run keeps the run running', ['done', 'queued'], 'running'],
    ['all done is done', ['done', 'done'], 'done'],
    ['done plus failed is partial', ['done', 'failed'], 'partial'],
    ['done plus cancelled is partial', ['done', 'cancelled'], 'partial'],
    ['no done run is failed', ['failed', 'cancelled'], 'failed'],
    ['a single failed run is failed', ['failed'], 'failed'],
    ['no runs left counts as done', [], 'done'],
  ];
  it.each(cases)('AC-13: status for each combination: %s', (_name, statuses, expected) => {
    // the status follows the AC-13 table
    expect(multiRunStatus(statuses)).toBe(expected);
  });
});

describe('live duration', () => {
  it('C2: the live duration is the time since the executor started the run', () => {
    // 2.5 s after the start
    expect(liveDurationMs(10_000, 12_500)).toBe(2_500);
  });

  it('C2: a clock that is behind the start never gives a negative duration', () => {
    // clamped to zero
    expect(liveDurationMs(10_000, 9_000)).toBe(0);
  });
});

describe('run totals', () => {
  const done = (costUsd: number | null, tokensIn: number | null, tokensOut: number | null) => ({
    status: 'done' as const,
    costUsd,
    tokensIn,
    tokensOut,
  });

  it('AC-14: wall time is finished_at minus ran_at once every run ended', () => {
    // 90 s between the start and the end of the last run
    expect(runTotals([done(0.1, 1, 1)], 1_000, 91_000).totalDurationMs).toBe(90_000);
  });

  it('AC-14: wall time is null while a run is running or queued, or finished_at is unset', () => {
    const running = { status: 'running' as const, costUsd: null, tokensIn: null, tokensOut: null };
    const queued = { ...running, status: 'queued' as const };
    // an open run means no wall time yet, even with finished_at set
    expect([
      runTotals([done(0, 0, 0), running], 0, 5).totalDurationMs,
      runTotals([queued], 0, 5).totalDurationMs,
      runTotals([done(0, 0, 0)], 0, null).totalDurationMs,
    ]).toEqual([null, null, null]);
  });

  it('AC-14: cost sums the known costs, tokens treat null as 0', () => {
    const totals = runTotals([done(0.25, 10, 5), done(null, null, 7), done(0.5, 3, null)], 0, 1);
    // the null cost is skipped, null tokens count as 0
    expect(totals).toEqual({ totalDurationMs: 1, totalCostUsd: 0.75, totalTokensIn: 13, totalTokensOut: 12 });
  });

  it('AC-14: the cost is null when no run has a known cost', () => {
    // no known cost at all gives null, not 0
    expect(runTotals([done(null, 1, 1), done(null, 1, 1)], 0, 1).totalCostUsd).toBeNull();
  });

  it('EC-20: totals follow the runs that remain', () => {
    // no runs: no cost, zero tokens
    expect(runTotals([], 0, 4)).toEqual({ totalDurationMs: 4, totalCostUsd: null, totalTokensIn: 0, totalTokensOut: 0 });
  });
});

describe('attribution', () => {
  it('AC-65: the stored snapshot name wins over the current name', () => {
    // a renamed agent keeps its name at run time
    expect(attributionName('Old name', 'New name')).toBe('Old name');
  });

  it('AC-65: without a snapshot the current name is used, and without an agent "Deleted agent"', () => {
    // current name, then the fixed label (an empty snapshot counts as none)
    expect([attributionName(null, 'Current'), attributionName('', 'Current'), attributionName(null, null)]).toEqual([
      'Current',
      'Current',
      'Deleted agent',
    ]);
  });

  it('AC-16: an attribution carries all six fields', () => {
    const attribution = buildAttribution(
      { runId: 'r1', agentId: null, snapshotName: 'Sec', currentName: null, agentVersion: 3, source: 'local' },
      'm1',
    );
    // the deleted agent keeps its stored name and version, with null agent id
    expect(attribution).toEqual({
      runId: 'r1',
      agentId: null,
      agentName: 'Sec',
      agentVersion: 3,
      source: 'local',
      multiRunId: 'm1',
    });
  });
});
