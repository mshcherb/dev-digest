import { describe, it, expect } from 'vitest';
import type { GroupableFinding } from '../src/modules/reviews/domain/finding-grouping.js';
import { buildLocationRows, type RowRun } from '../src/modules/reviews/domain/location-rows.js';
import type { ColumnStatus } from '../src/modules/reviews/domain/multi-agent-status.js';

const run = (n: number, status: ColumnStatus = 'done'): RowRun => ({
  runId: `run-${n}`,
  agentId: `agent-${n}`,
  agentName: `Agent ${n}`,
  status,
});

const f = (over: Partial<GroupableFinding> & { id: string; runOrder: number }): GroupableFinding => ({
  runId: `run-${over.runOrder}`,
  file: 'a.ts',
  startLine: 10,
  endLine: 12,
  severity: 'WARNING',
  category: 'bug',
  title: `title ${over.id}`,
  confidence: 0.5,
  ...over,
});

const verdicts = (row: { takes: { verdict: string }[] }) => row.takes.map((t) => t.verdict);

describe('location rows', () => {
  it('AC-21: three agents (one flags, one does not, one failed) give one row with three takes', () => {
    const rows = buildLocationRows([f({ id: 'a', runOrder: 0, severity: 'CRITICAL' })], [run(0), run(1), run(2, 'failed')]);
    // one row; takes in column order: severity, did not flag, failed
    expect(rows.map((r) => [r.file, r.startLine, r.endLine, verdicts(r)])).toEqual([
      ['a.ts', 10, 12, ['CRITICAL', 'ignored', 'failed']],
    ]);
  });

  it('AC-21: the take of an agent is its highest severity in the cluster (EC-7), with the finding title as note', () => {
    const rows = buildLocationRows(
      [
        f({ id: 'a', runOrder: 0, severity: 'SUGGESTION', title: 'minor' }),
        f({ id: 'b', runOrder: 0, severity: 'CRITICAL', title: 'major', startLine: 11 }),
      ],
      [run(0)],
    );
    // one take with the higher severity and its title
    expect(rows[0]!.takes).toEqual([{ agentId: 'agent-0', agentName: 'Agent 0', verdict: 'CRITICAL', note: 'major' }]);
  });

  it('AC-21: the row title follows the representative order: severity, confidence, run order, id', () => {
    const t = (items: GroupableFinding[]) => buildLocationRows(items, [run(0), run(1)])[0]!.title;
    // severity first
    expect(t([f({ id: 'a', runOrder: 0, confidence: 0.9 }), f({ id: 'b', runOrder: 1, severity: 'CRITICAL', confidence: 0.1 })])).toBe('title b');
    // then confidence
    expect(t([f({ id: 'a', runOrder: 0, confidence: 0.4 }), f({ id: 'b', runOrder: 1, confidence: 0.8 })])).toBe('title b');
    // then the earlier run
    expect(t([f({ id: 'z', runOrder: 0 }), f({ id: 'a', runOrder: 1 })])).toBe('title z');
    // then the lowest id
    expect(t([f({ id: 'q', runOrder: 0 }), f({ id: 'c', runOrder: 0 })])).toBe('title c');
  });

  it('AC-21: rows are ordered by file and line and clusters merge transitively', () => {
    const rows = buildLocationRows(
      [
        f({ id: 'a', runOrder: 0, file: 'b.ts', startLine: 1, endLine: 1 }),
        f({ id: 'b', runOrder: 0, startLine: 30, endLine: 31 }),
        f({ id: 'c', runOrder: 0, startLine: 10, endLine: 12 }),
        f({ id: 'd', runOrder: 0, startLine: 12, endLine: 20 }),
      ],
      [run(0)],
    );
    // a.ts 10-20 (merged), a.ts 30-31, b.ts 1-1
    expect(rows.map((r) => `${r.file}:${r.startLine}-${r.endLine}`)).toEqual(['a.ts:10-20', 'a.ts:30-31', 'b.ts:1-1']);
  });

  describe('AC-22: conflict rule', () => {
    const rowFor = (flags: Record<number, GroupableFinding['severity']>, runs: RowRun[]) =>
      buildLocationRows(
        Object.entries(flags).map(([n, severity]) => f({ id: `f${n}`, runOrder: Number(n), severity })),
        runs,
      )[0]!;

    it('one flagged and one did not: a conflict', () => {
      // done agents disagree
      expect(rowFor({ 0: 'WARNING' }, [run(0), run(1)]).isConflict).toBe(true);
    });

    it('different severities among the flagging agents: a conflict', () => {
      // both flagged, but not alike
      expect(rowFor({ 0: 'WARNING', 1: 'CRITICAL' }, [run(0), run(1)]).isConflict).toBe(true);
    });

    it('all flagged with one severity: not a conflict', () => {
      // full agreement
      expect(rowFor({ 0: 'WARNING', 1: 'WARNING' }, [run(0), run(1)]).isConflict).toBe(false);
    });

    it('flagged plus failed only: not a conflict', () => {
      // a failed run cannot disagree
      expect(rowFor({ 0: 'WARNING' }, [run(0), run(1, 'failed')]).isConflict).toBe(false);
    });

    it('flagged plus cancelled only: not a conflict', () => {
      // a cancelled run cannot disagree
      expect(rowFor({ 0: 'WARNING' }, [run(0), run(1, 'cancelled')]).isConflict).toBe(false);
    });

    it('flagged, did not flag and failed: a conflict among the done agents only', () => {
      // the failed take is ignored, the other two disagree
      expect(rowFor({ 0: 'WARNING' }, [run(0), run(1), run(2, 'failed')]).isConflict).toBe(true);
    });
  });

  it('AC-24: a running or queued agent gets a pending take and does not make the row a conflict', () => {
    const rows = buildLocationRows([f({ id: 'a', runOrder: 0 })], [run(0), run(1, 'running'), run(2, 'queued')]);
    // pending, never "ignored"; the only done agent flagged, so no conflict
    expect([verdicts(rows[0]!), rows[0]!.isConflict]).toEqual([['WARNING', 'pending', 'pending'], false]);
  });

  it('AC-24: the pending take becomes the final take on the next read, and the conflict appears', () => {
    const findings = [f({ id: 'a', runOrder: 0 })];
    const during = buildLocationRows(findings, [run(0), run(1, 'running')])[0]!;
    const after = buildLocationRows(findings, [run(0), run(1, 'done')])[0]!;
    // while running: pending without conflict; after the end the agent "did not flag" and the row conflicts
    expect([verdicts(during), during.isConflict, verdicts(after), after.isConflict]).toEqual([
      ['WARNING', 'pending'],
      false,
      ['WARNING', 'ignored'],
      true,
    ]);
  });

  it('C1: a single agent with findings gets one row per cluster, never a conflict', () => {
    const rows = buildLocationRows(
      [f({ id: 'a', runOrder: 0, startLine: 1, endLine: 2 }), f({ id: 'b', runOrder: 0, startLine: 40, endLine: 41 })],
      [run(0)],
    );
    // two rows, one take each, no conflict
    expect(rows.map((r) => [r.takes.length, r.isConflict])).toEqual([
      [1, false],
      [1, false],
    ]);
  });

  it('C1: no findings gives no rows', () => {
    // the UI then shows "No overlapping findings"
    expect(buildLocationRows([], [run(0), run(1)])).toEqual([]);
  });

  it('AC-20 / NFR-04: shuffled input gives byte-identical rows', () => {
    const findings = [
      f({ id: 'a', runOrder: 0, severity: 'CRITICAL' }),
      f({ id: 'b', runOrder: 1, startLine: 11, endLine: 15 }),
      f({ id: 'c', runOrder: 1, file: 'z.ts' }),
      f({ id: 'd', runOrder: 0, startLine: 80, endLine: 80 }),
    ];
    const runs = [run(0), run(1)];
    const reference = JSON.stringify(buildLocationRows(findings, runs));
    // reversed and rotated input produce the same text
    expect([[...findings].reverse(), [...findings.slice(2), ...findings.slice(0, 2)]].map((x) => JSON.stringify(buildLocationRows(x, runs)))).toEqual([
      reference,
      reference,
    ]);
  });
});
