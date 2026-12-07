// Run: node --test .claude/skills/workflow-retro/scripts/retro.test.mjs
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { after, describe, test } from 'node:test';
import {
  analyzeRecords, baseModel, duplicateReads, launchedBy, ledgerRow, maxConcurrency, parseJsonl, projectSlug,
  requestCost, signals,
} from './lib.mjs';
import { appendLedger, buildReport, parseArgs, renderMarkdown, resolveSession } from './retro.mjs';

const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), 'retro.mjs');
const ROOT = '11111111-1111-4111-8111-111111111111';
const CHILD = '22222222-2222-4222-8222-222222222222';
const FORK = '33333333-3333-4333-8333-333333333333';
const OTHER = '44444444-4444-4444-8444-444444444444';
const SECRET = 'SECRET-TOKEN-must-not-leak';

const ts = (min) => new Date(Date.UTC(2026, 11, 7, 10, 0) + min * 60_000).toISOString();
const usage = (input, cacheRead, cacheWrite, output, w1h = 0) => ({
  input_tokens: input, cache_read_input_tokens: cacheRead, cache_creation_input_tokens: cacheWrite,
  output_tokens: output, cache_creation: { ephemeral_1h_input_tokens: w1h, ephemeral_5m_input_tokens: cacheWrite - w1h },
  speed: 'standard',
});
// One API response streamed as several records: same message.id, same usage, one content block each.
const assistant = (min, id, model, u, blocks) => blocks.map((b) => ({
  type: 'assistant', timestamp: ts(min), message: { id, model, usage: u, content: [b] },
}));
const user = (min, content) => ({ type: 'user', timestamp: ts(min), message: { role: 'user', content } });
const toolUse = (id, name, input) => ({ type: 'tool_use', id, name, input });
const toolResult = (id, text, isError = false) => ({ type: 'tool_result', tool_use_id: id, content: text, is_error: isError });
const jsonl = (records) => `${records.map((r) => JSON.stringify(r)).join('\n')}\n`;

function fixture() {
  const dir = mkdtempSync(join(tmpdir(), 'retro-'));
  const root = [
    { type: 'custom-title', customTitle: 'Root run', sessionId: ROOT },
    user(0, `start ${SECRET}`),
    ...assistant(1, 'msg_r1', 'claude-opus-5-5', usage(10, 1000, 500, 100), [
      { type: 'text', text: `thinking about ${SECRET}` },
      toolUse('tu_a1', 'Agent', { subagent_type: 'researcher', description: 'Find things', prompt: SECRET }),
      toolUse('tu_a2', 'Agent', { subagent_type: 'implementer', description: 'Build it', run_in_background: true }),
    ]),
    user(2, [toolResult('tu_a1', SECRET), toolResult('tu_a2', 'launched')]),
    ...assistant(3, 'msg_r2', 'claude-opus-5-5', usage(5, 2000, 0, 50), [toolUse('tu_r1', 'Read', { file_path: '/repo/a.md' })]),
    user(4, [toolResult('tu_r1', 'boom', true)]),
    { type: 'system', subtype: 'compact_boundary', timestamp: ts(5) },
    ...assistant(30, 'msg_r3', 'claude-opus-5-5', usage(1, 3000, 0, 10), [{ type: 'text', text: 'done' }]),
    ...assistant(30, 'msg_syn', '<synthetic>', usage(0, 0, 0, 0), [{ type: 'text', text: 'x' }]),
  ];
  writeFileSync(join(dir, `${ROOT}.jsonl`), jsonl(root));
  mkdirSync(join(dir, ROOT, 'subagents'), { recursive: true });
  writeFileSync(join(dir, ROOT, 'custom-title.json'), JSON.stringify({ customTitle: 'Root run' }));
  const sub = join(dir, ROOT, 'subagents');
  writeFileSync(join(sub, 'agent-aaa.jsonl'), jsonl([
    { type: 'user', isSidechain: true, agentId: 'aaa', timestamp: ts(1), message: { role: 'user', content: SECRET } },
    ...assistant(2, 'msg_a1', 'claude-sonnet-5-5', usage(3, 0, 4000, 200), [
      toolUse('tu_x1', 'Read', { file_path: '/repo/a.md' }), toolUse('tu_x2', 'Grep', { pattern: SECRET }),
    ]),
    user(3, [toolResult('tu_x1', SECRET), toolResult('tu_x2', '')]),
    ...assistant(6, 'msg_a2', 'claude-sonnet-5-5', usage(1, 4000, 100, 20), [
      toolUse('tu_x3', 'Agent', { subagent_type: 'Explore', description: 'Nested look' }),
    ]),
    ...assistant(9, 'msg_a3', 'claude-sonnet-5-5', usage(1, 4100, 0, 5), [toolUse('tu_x4', 'Skill', { skill: 'code-review' })]),
  ]));
  writeFileSync(join(sub, 'agent-aaa.meta.json'), JSON.stringify({ agentType: 'researcher', toolUseId: 'tu_a1', spawnDepth: 1 }));
  writeFileSync(join(sub, 'agent-bbb.jsonl'), jsonl([
    ...assistant(2, 'msg_b1', 'claude-haiku-5-5', usage(2, 100, 1000, 30), [toolUse('tu_y1', 'Read', { file_path: '/repo/a.md' })]),
    ...assistant(8, 'msg_b2', 'mystery-model-9', usage(1, 1, 1, 1), [{ type: 'text', text: 'ok' }]),
  ]));
  writeFileSync(join(sub, 'agent-bbb.meta.json'), JSON.stringify({ agentType: 'implementer', toolUseId: 'tu_a2', spawnDepth: 1 }));
  writeFileSync(join(sub, 'agent-ccc.jsonl'), jsonl([
    ...assistant(6.5, 'msg_c1', 'claude-haiku-5-5', usage(1, 0, 500, 5), [toolUse('tu_z1', 'Read', { file_path: '/repo/a.md' })]),
  ]));
  writeFileSync(join(sub, 'agent-ddd.jsonl'), jsonl([
    ...assistant(9.5, 'msg_d1', 'claude-sonnet-5-5', usage(1, 0, 300, 5), [{ type: 'text', text: 'review' }]),
  ]));
  writeFileSync(join(sub, 'agent-ddd.meta.json'), JSON.stringify({ agentType: 'general-purpose', spawnDepth: 2, parentAgentId: 'aaa' }));
  writeFileSync(join(sub, 'agent-ccc.meta.json'), JSON.stringify({ agentType: 'Explore', spawnDepth: 2, parentAgentId: 'aaa' }));

  // A session launched from ROOT: the derived-from record is not the first line.
  writeFileSync(join(dir, `${CHILD}.jsonl`), jsonl([
    { type: 'custom-title', customTitle: 'Child stage', sessionId: CHILD },
    { type: 'derived-from', sessionId: CHILD, sessions: [{ id: ROOT, via: 'launch', started: CHILD }] },
    ...assistant(40, 'msg_k1', 'claude-opus-5-5', usage(4, 500, 50, 40), [{ type: 'text', text: 'hi' }]),
  ]));
  // A fork ("btw") of ROOT copies its history: never a linked session.
  writeFileSync(join(dir, `${FORK}.jsonl`), jsonl([
    { type: 'derived-from', sessionId: FORK, sessions: [{ id: ROOT, via: 'fork' }, { id: ROOT, via: 'launch', started: FORK }] },
    ...assistant(1, 'msg_r1', 'claude-opus-5-5', usage(10, 1000, 500, 100), [{ type: 'text', text: 'copy' }]),
  ]));
  writeFileSync(join(dir, `${OTHER}.jsonl`), jsonl([{ type: 'custom-title', customTitle: 'Unrelated thing' }]));
  utimesSync(join(dir, `${OTHER}.jsonl`), new Date(), new Date(Date.now() + 60_000));
  return dir;
}

const dirs = [];
const fx = () => { const d = fixture(); dirs.push(d); return d; };
after(() => { for (const d of dirs) rmSync(d, { recursive: true, force: true }); });

describe('lib', () => {
  test('usage counts once per message id and skips synthetic records', () => {
    const m = analyzeRecords(parseJsonl(readFileSync(join(fx(), `${ROOT}.jsonl`), 'utf8')));
    assert.equal(m.requests, 3);
    assert.deepEqual(m.tokens, { input: 16, output: 160, cacheRead: 6000, cacheWrite: 500 });
    assert.equal(m.toolCalls, 3);
    assert.equal(m.toolErrors, 1);
    assert.equal(m.parallelToolBatches, 1);
    assert.equal(m.compactions, 1);
    assert.equal(m.title, 'Root run');
    assert.equal(m.peakContext, 3001);
    assert.equal(m.spawns.length, 2);
    assert.deepEqual(m.reads, ['/repo/a.md']);
  });

  test('active time drops gaps over the idle threshold', () => {
    const m = analyzeRecords(parseJsonl(readFileSync(join(fx(), `${ROOT}.jsonl`), 'utf8')), { idleGapSec: 300 });
    assert.equal(m.wallMs, 30 * 60_000);
    assert.equal(m.activeMs, 4 * 60_000);
  });

  test('cost uses the price table, 1h cache writes at 2x and fast mode at 2x', () => {
    const u = { input: 1e6, output: 1e6, cacheRead: 1e6, cacheWrite: 2e6, cacheWrite1h: 1e6 };
    // opus 5.5: 4 + 20 + 0.2 + 5 (5m write) + 8 (1h write)
    assert.equal(requestCost('claude-opus-5-5', u), 37.2);
    assert.equal(requestCost('claude-opus-5-5', u, 'fast'), 74.4);
    assert.equal(requestCost('claude-sonnet-5-5', u, 'fast'), null);
    assert.equal(requestCost('mystery-model-9', u), null);
    assert.equal(baseModel('claude-opus-5-5[1m]'), 'claude-opus-5-5');
  });

  test('concurrency counts open intervals', () => {
    assert.equal(maxConcurrency([[0, 10], [5, 15], [12, 20], [20, 30]]), 2);
    assert.equal(maxConcurrency([[0, 1], [1, 2]]), 1);
    assert.equal(maxConcurrency([]), 0);
  });

  test('launchedBy takes launch relations anywhere in the file and skips forks', () => {
    assert.equal(launchedBy([{ type: 'x' }, { type: 'derived-from', sessions: [{ id: 'P', via: 'launch', started: 'C' }] }], 'C'), 'P');
    assert.equal(launchedBy([{ type: 'derived-from', sessions: [{ id: 'P', via: 'fork' }, { id: 'P', via: 'launch', started: 'C' }] }], 'C'), null);
    assert.equal(launchedBy([{ type: 'derived-from', sessions: [{ id: 'P', via: 'launch', started: 'OTHER' }] }], 'C'), null);
    assert.equal(launchedBy([{ type: 'derived-from', sessions: [{ id: 'P', via: 'compact' }] }], 'C'), null);
  });

  test('duplicate reads across and within units', () => {
    const d = duplicateReads([
      { label: 'a', reads: ['/f', '/f', '/f', '/g'] }, { label: 'b', reads: ['/f'] }, { label: 'c', reads: ['/g'] },
    ]);
    assert.deepEqual(d.shared.map((x) => [x.file, x.units.length]), [['/f', 2], ['/g', 2]]);
    assert.deepEqual(d.repeats, [{ unit: 'a', file: '/f', times: 3 }]);
  });

  test('projectSlug matches the Claude Code folder name', () => {
    assert.equal(projectSlug('/home/michael/project/dev-digest'), '-home-michael-project-dev-digest');
    assert.equal(projectSlug('/a/b.c_d'), '-a-b-c-d');
  });
});

describe('report', () => {
  test('deep report covers subagents, nesting and launched sessions, not forks', () => {
    const r = buildReport(fx(), ROOT);
    assert.equal(r.counts.sessions, 2);
    assert.equal(r.counts.agents, 4);
    assert.equal(r.counts.maxDepth, 2);
    const nested = r.units.find((u) => u.agentType === 'Explore');
    assert.equal(nested.parent, 'researcher#1');
    assert.equal(nested.description, 'Nested look');
    const forked = r.units.find((u) => u.agentType === 'general-purpose');
    assert.equal(forked.description, '/code-review', 'a skill fork is matched to the Skill call before it');
    assert.equal(forked.parent, 'researcher#1');
    assert.equal(r.units.find((u) => u.agentType === 'implementer').background, true);
    assert.equal(r.totals.requests, 3 + 3 + 2 + 1 + 1 + 1);
    assert.equal(r.totals.tokens.cacheRead, 6000 + 8100 + 101 + 0 + 0 + 500);
    assert.equal(r.totals.toolCalls, 3 + 4 + 1 + 1);
    assert.equal(r.totals.cost, null, 'an unpriced model makes the total unknown');
    assert.deepEqual(r.totals.unpriced, ['mystery-model-9']);
    assert.ok(r.totals.costPartial > 0);
    assert.equal(r.parallel.maxAgents, 2);
    assert.equal(r.split.rootSubagents.count, 4);
    assert.equal(r.split.linkedSessions.count, 1);
    assert.equal(r.units[0].id, ROOT);
    assert.deepEqual(r.duplicates.shared[0], { file: '/repo/a.md', units: ['S0', 'researcher#1', 'implementer#1', 'Explore#1'] });
    assert.ok(r.signals.some((s) => s.kind === 'preload-shared-file'));
    assert.ok(r.signals.some((s) => s.kind === 'split-overloaded-role' && s.evidence.startsWith('S0')), 'compaction flags the root');
  });

  test('--no-linked keeps only the root session and its subagents', () => {
    const r = buildReport(fx(), ROOT, { linked: false });
    assert.equal(r.counts.sessions, 1);
    assert.equal(r.counts.agents, 4);
  });

  test('a request copied into another log is counted once', () => {
    const dir = fx();
    writeFileSync(join(dir, `${CHILD}.jsonl`), jsonl([
      { type: 'derived-from', sessions: [{ id: ROOT, via: 'launch', started: CHILD }] },
      ...assistant(40, 'msg_r1', 'claude-opus-5-5', usage(10, 1000, 500, 100), [{ type: 'text', text: 'copy' }]),
    ]));
    const r = buildReport(dir, ROOT);
    assert.equal(r.totals.requests, 3 + 3 + 2 + 1 + 1);
    assert.equal(r.units.find((u) => u.id === CHILD).copiedRequests, 1);
  });

  test('markdown and ledger hold metrics, never log text', () => {
    const r = buildReport(fx(), ROOT);
    const md = renderMarkdown(r);
    const row = ledgerRow(r, { note: 'preload a.md | once' });
    for (const s of [md, row]) assert.ok(!s.includes(SECRET));
    assert.match(md, /Order of agents/);
    assert.match(md, /researcher#1 \| S0/);
    assert.equal(row.split(' | ').length, 17);
    assert.match(row, /\| 2026-12-07 \| 11111111 \| Root run \| deep \| 2 \| 4 \| 11 \| 9 \|/);
    assert.match(row, /unknown \(≥\$/);
    assert.match(row, /preload a\.md \/ once \|$/);
  });

  test('signals stay quiet below the thresholds', () => {
    const quiet = { duplicates: { shared: [], repeats: [] }, parallel: { maxAgents: 1, childCacheWrite: 0 },
      units: [{ label: 'S0', kind: 'session', peakContext: 10, toolCalls: 2, compactions: 0, toolErrors: 0, requests: 1,
        tokens: { input: 1, cacheRead: 0, cacheWrite: 1, output: 1 }, wallMs: 10, activeMs: 10 }] };
    assert.deepEqual(signals(quiet), []);
  });
});

describe('cli', () => {
  test('resolveSession by prefix, title words and newest file', () => {
    const dir = fx();
    assert.equal(resolveSession(dir, '1111'), ROOT);
    assert.equal(resolveSession(dir, 'root RUN'), ROOT);
    assert.equal(resolveSession(dir, null), OTHER);
    assert.throws(() => resolveSession(dir, 'nothing like this'), /no session matches/);
  });

  test('parseArgs', () => {
    assert.deepEqual(parseArgs(['abc', 'def', '--no-linked', '--ledger', 'l.md', '--note', 'n', '--idle-gap', '60']),
      { linked: false, json: false, idleGap: 60, query: 'abc def', projectDir: null, ledger: 'l.md', note: 'n' });
    assert.throws(() => parseArgs(['--bogus']), /unknown option/);
  });

  test('ledger is created with its header once, then rows are appended', () => {
    const dir = fx();
    const file = join(dir, 'ledger.md');
    appendLedger(file, '| row 1 |');
    appendLedger(file, '| row 2 |');
    const text = readFileSync(file, 'utf8');
    assert.equal(text.match(/\| Date \|/g).length, 1);
    assert.match(text, /\| row 1 \|\n\| row 2 \|\n$/);
  });

  test('the script runs end to end and exits 1 with a message on a bad session', () => {
    const dir = fx();
    const ok = spawnSync(process.execPath, [SCRIPT, ROOT.slice(0, 8), '--project-dir', dir, '--json'], { encoding: 'utf8' });
    assert.equal(ok.status, 0, ok.stderr);
    const r = JSON.parse(ok.stdout);
    assert.equal(r.counts.agents, 4);
    assert.ok(!ok.stdout.includes(SECRET));
    assert.ok(r.units.every((u) => !('reads' in u)));
    const bad = spawnSync(process.execPath, [SCRIPT, 'zzz', '--project-dir', dir], { encoding: 'utf8' });
    assert.equal(bad.status, 1);
    assert.match(bad.stderr, /retro: no session matches/);
  });
});
