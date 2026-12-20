#!/usr/bin/env node
// workflow-retro metrics: reads Claude Code session logs from disk and prints run metrics (mode deep, or session with --no-linked).
// Usage: node .claude/skills/workflow-retro/scripts/retro.mjs [<session id | id prefix | title words>]
//          [--project-dir <dir>] [--no-linked] [--json] [--ledger <file> --note "<top action>"] [--idle-gap <sec>]
// Read-only on the logs. Writes only the --ledger file (one appended row). Prints metrics, never log text.
import { appendFileSync, existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, join, relative } from 'node:path';
import {
  analyzeRecords, duplicateReads, fmtDur, fmtTok, fmtUsd, launchedBy, LEDGER_HEADER, ledgerRow, maxConcurrency,
  parseJsonl, PRICES_SOURCE, projectSlug, signals, sumTokens,
} from './lib.mjs';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export function parseArgs(argv) {
  const o = { linked: true, json: false, idleGap: 300, query: null, projectDir: null, ledger: null, note: '' };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--no-linked') o.linked = false;
    else if (a === '--json') o.json = true;
    else if (a === '--project-dir') o.projectDir = argv[++i];
    else if (a === '--ledger') o.ledger = argv[++i];
    else if (a === '--note') o.note = argv[++i] ?? '';
    else if (a === '--idle-gap') o.idleGap = Number(argv[++i]);
    else if (a.startsWith('--')) throw new Error(`unknown option ${a}`);
    else o.query = o.query ? `${o.query} ${a}` : a;
  }
  return o;
}

/** Only the `derived-from` lines of a log, parsed; the rest is skipped without JSON.parse. */
function derivedFromRecords(file) {
  const out = [];
  for (const line of readFileSync(file, 'utf8').split('\n')) {
    if (!line.includes('"type":"derived-from"')) continue;
    try { out.push(JSON.parse(line)); } catch { /* partial line */ }
  }
  return out;
}

function readJson(file) {
  try { return JSON.parse(readFileSync(file, 'utf8')); } catch { return null; }
}

function mainSessions(dir) {
  return readdirSync(dir).filter((f) => f.endsWith('.jsonl') && UUID.test(f.slice(0, -6))).map((f) => f.slice(0, -6));
}

function sessionTitle(dir, id) {
  return readJson(join(dir, id, 'custom-title.json'))?.customTitle ?? null;
}

/** Session id from an id, an id prefix or words of its title; none → the most recently written session. */
export function resolveSession(dir, query) {
  const ids = mainSessions(dir);
  if (!ids.length) throw new Error(`no session logs in ${dir}`);
  if (!query) {
    return ids.map((id) => [id, statSync(join(dir, `${id}.jsonl`)).mtimeMs]).sort((a, b) => b[1] - a[1])[0][0];
  }
  const byId = ids.filter((id) => id.startsWith(query));
  if (byId.length === 1) return byId[0];
  if (byId.length > 1) throw new Error(`ambiguous id prefix ${query}: ${byId.slice(0, 5).join(', ')}`);
  const q = query.toLowerCase();
  const byTitle = ids.filter((id) => (sessionTitle(dir, id) ?? '').toLowerCase().includes(q));
  if (byTitle.length === 1) return byTitle[0];
  if (byTitle.length > 1) {
    throw new Error(`several sessions match "${query}": ${byTitle.slice(0, 5).map((id) => `${id.slice(0, 8)} ${sessionTitle(dir, id)}`).join('; ')}`);
  }
  throw new Error(`no session matches "${query}"`);
}

/** parent session id → ids of sessions it launched (`derived-from` … `via: launch`). */
export function launchIndex(dir) {
  const idx = new Map();
  for (const id of mainSessions(dir)) {
    const parent = launchedBy(derivedFromRecords(join(dir, `${id}.jsonl`)), id);
    if (!parent) continue;
    if (!idx.has(parent)) idx.set(parent, []);
    idx.get(parent).push(id);
  }
  return idx;
}

export function buildReport(dir, rootId, { linked = true, idleGap = 300 } = {}) {
  const units = [];
  const typeCount = {};
  const index = linked ? launchIndex(dir) : new Map();
  const seen = new Set();
  const seenMsg = new Set();
  let sessionNo = 0;

  const visit = (id, parentLabel, level) => {
    if (seen.has(id)) return;
    seen.add(id);
    const m = analyzeRecords(parseJsonl(readFileSync(join(dir, `${id}.jsonl`), 'utf8')), { idleGapSec: idleGap, seen: seenMsg });
    const label = `S${sessionNo++}`;
    const sess = { ...m, label, kind: 'session', id, parent: parentLabel, level,
      title: sessionTitle(dir, id) ?? m.title, agentType: 'session', description: '' };
    units.push(sess);

    const subDir = join(dir, id, 'subagents');
    const subs = existsSync(subDir) ? readdirSync(subDir).filter((f) => f.endsWith('.jsonl')) : [];
    const spawnById = new Map();
    for (const s of m.spawns) spawnById.set(s.toolUseId, s);
    const agents = subs.map((f) => {
      const agentId = basename(f, '.jsonl').replace(/^agent-/, '');
      const meta = readJson(join(subDir, f.replace(/\.jsonl$/, '.meta.json'))) ?? {};
      const am = analyzeRecords(parseJsonl(readFileSync(join(subDir, f), 'utf8')), { idleGapSec: idleGap, seen: seenMsg });
      for (const s of am.spawns) spawnById.set(s.toolUseId, s);
      return { agentId, meta, am };
    }).sort((a, b) => (a.am.start ?? 0) - (b.am.start ?? 0));
    const labelOf = new Map();
    const used = new Set();
    // Nested agents (spawnDepth 2+) have no toolUseId in meta: take the parent's latest unused spawn before start.
    const nestedSpawn = (meta, am) => {
      const parent = agents.find((a) => a.agentId === meta.parentAgentId);
      const cands = (parent?.am.spawns ?? []).filter((s) => !used.has(s.toolUseId) && s.ts <= (am.start ?? Infinity));
      return cands.at(-1);
    };
    for (const { agentId, meta, am } of agents) {
      const type = meta.agentType ?? 'agent';
      typeCount[type] = (typeCount[type] ?? 0) + 1;
      labelOf.set(agentId, `${type}#${typeCount[type]}`);
      const spawn = spawnById.get(meta.toolUseId) ?? (meta.parentAgentId ? nestedSpawn(meta, am) : undefined);
      if (spawn) used.add(spawn.toolUseId);
      units.push({ ...am, label: labelOf.get(agentId), kind: 'subagent', id: agentId, sessionId: id,
        parentAgentId: meta.parentAgentId ?? null, level, depth: meta.spawnDepth ?? 1, agentType: type,
        description: spawn?.description ?? String(meta.description ?? '').slice(0, 80),
        background: spawn?.background ?? meta.requestShape === 'background', title: null });
    }
    for (const u of units) {
      if (u.kind === 'subagent' && u.sessionId === id) {
        u.parent = u.parentAgentId ? (labelOf.get(u.parentAgentId) ?? `agent ${u.parentAgentId}`) : label;
      }
    }
    for (const child of index.get(id) ?? []) visit(child, label, level + 1);
  };
  visit(rootId, null, 0);

  const sessions = units.filter((u) => u.kind === 'session');
  const subagents = units.filter((u) => u.kind === 'subagent');
  const starts = units.map((u) => u.start).filter((x) => x != null);
  const ends = units.map((u) => u.end).filter((x) => x != null);
  const anyUnknown = units.some((u) => u.cost === null && u.requests > 0);
  const costPartial = units.reduce((n, u) => n + (u.cost ?? u.costPartial ?? 0), 0);
  const cwd = process.cwd();
  const rel = (p) => (p.startsWith(`${cwd}/`) ? relative(cwd, p) : p);

  const report = {
    mode: linked ? 'deep' : 'session',
    projectDir: dir,
    pricesSource: PRICES_SOURCE,
    root: units[0],
    counts: { sessions: sessions.length, agents: subagents.length,
      maxDepth: subagents.reduce((n, u) => Math.max(n, u.depth), 0) },
    totals: {
      tokens: sumTokens(units),
      requests: units.reduce((n, u) => n + u.requests, 0),
      toolCalls: units.reduce((n, u) => n + u.toolCalls, 0),
      toolErrors: units.reduce((n, u) => n + u.toolErrors, 0),
      cost: anyUnknown ? null : costPartial,
      costPartial,
      unpriced: [...new Set(units.flatMap((u) => u.unpriced))],
      wallMs: starts.length ? Math.max(...ends) - Math.min(...starts) : 0,
    },
    split: {
      rootOwn: { tokens: units[0].tokens, cost: units[0].cost, requests: units[0].requests },
      rootSubagents: { tokens: sumTokens(subagents.filter((u) => u.sessionId === rootId)),
        count: subagents.filter((u) => u.sessionId === rootId).length },
      linkedSessions: { tokens: sumTokens(units.filter((u) => u.level > 0)), count: sessions.length - 1 },
    },
    parallel: {
      maxAgents: maxConcurrency(subagents.map((u) => [u.start, u.end])),
      maxSessions: maxConcurrency(sessions.map((u) => [u.start, u.end])),
      parallelToolBatches: units.reduce((n, u) => n + u.parallelToolBatches, 0),
      childCacheWrite: subagents.reduce((n, u) => n + u.tokens.cacheWrite, 0),
    },
    units: [...units].sort((a, b) => (a.start ?? 0) - (b.start ?? 0)),
  };
  report.units.splice(report.units.indexOf(units[0]), 1);
  report.units.unshift(units[0]);
  report.duplicates = duplicateReads(units, rel);
  report.signals = signals(report);
  return report;
}

const topTools = (tools, n = 3) => Object.entries(tools).sort((a, b) => b[1] - a[1]).slice(0, n)
  .map(([k, v]) => `${k.replace(/^mcp__[^_]+(?:_[^_]+)*?__/, 'mcp:')} ${v}`).join(', ');
const tokCols = (t) => `${fmtTok(t.input)} | ${fmtTok(t.cacheRead)} | ${fmtTok(t.cacheWrite)} | ${fmtTok(t.output)}`;

export function renderMarkdown(r) {
  const t = r.totals;
  const t0 = r.root.start ?? 0;
  const L = [];
  L.push(`## workflow-retro (${r.mode}): ${r.root.title ?? '(untitled)'} \`${r.root.id.slice(0, 8)}\``);
  L.push('');
  L.push(`Sessions ${r.counts.sessions} · subagents ${r.counts.agents} (max nesting ${r.counts.maxDepth}) · requests ${t.requests} · tool calls ${t.toolCalls} (${t.toolErrors} failed) · wall ${fmtDur(t.wallMs)} · active (root) ${fmtDur(r.root.activeMs)}`);
  L.push('');
  L.push('| Scope | Requests | Input | Cache read | Cache write | Output | Cost (API est.) |');
  L.push('|---|---|---|---|---|---|---|');
  L.push(`| Total | ${t.requests} | ${tokCols(t.tokens)} | ${t.cost == null ? `unknown (≥${fmtUsd(t.costPartial)})` : fmtUsd(t.cost)} |`);
  L.push(`| Root session only (what its own usage shows) | ${r.split.rootOwn.requests} | ${tokCols(r.split.rootOwn.tokens)} | ${fmtUsd(r.split.rootOwn.cost)} |`);
  L.push(`| Root's ${r.split.rootSubagents.count} subagents | | ${tokCols(r.split.rootSubagents.tokens)} | |`);
  L.push(`| ${r.split.linkedSessions.count} linked sessions with their subagents | | ${tokCols(r.split.linkedSessions.tokens)} | |`);
  L.push('');
  L.push(`Parallelism: up to ${r.parallel.maxAgents} subagents and ${r.parallel.maxSessions} sessions at once; ${r.parallel.parallelToolBatches} assistant turns sent several tool calls at once.`);
  if (t.unpriced.length) L.push(`Models without a price: ${t.unpriced.join(', ')}.`);
  L.push('');
  L.push('### Order of agents');
  L.push('| # | Start | Unit | Parent | Model | What | Wall | Req | Tools (failed) | Input | Cache read | Cache write | Output | Peak ctx | Cost | Top tools |');
  L.push('|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|');
  r.units.forEach((u, i) => {
    const what = u.kind === 'session' ? (u.title ?? '') : `${u.description}${u.background ? ' (bg)' : ''}`;
    L.push(`| ${i + 1} | +${fmtDur((u.start ?? t0) - t0)} | ${u.label} | ${u.parent ?? '-'} | ${Object.keys(u.models).join(', ') || '-'} | ${String(what).replace(/\|/g, '/')} | ${fmtDur(u.wallMs)} | ${u.requests} | ${u.toolCalls} (${u.toolErrors}) | ${tokCols(u.tokens)} | ${fmtTok(u.peakContext)} | ${fmtUsd(u.cost)} | ${topTools(u.tools)} |`);
  });
  L.push('');
  L.push('### Duplicated reads');
  if (!r.duplicates.shared.length && !r.duplicates.repeats.length) L.push('None found (Read tool only).');
  for (const d of r.duplicates.shared.slice(0, 10)) L.push(`- \`${d.file}\` read by ${d.units.length}: ${d.units.join(', ')}`);
  for (const d of r.duplicates.repeats.slice(0, 10)) L.push(`- ${d.unit} read \`${d.file}\` ${d.times} times`);
  L.push('');
  L.push('### Signals');
  if (!r.signals.length) L.push('None above the thresholds.');
  for (const s of r.signals) L.push(`- **${s.kind}**: ${s.evidence}`);
  L.push('');
  L.push(`Prices: ${r.pricesSource}. Cost is an estimate at API list prices, not a subscription bill.`);
  return L.join('\n');
}

export function appendLedger(file, row) {
  if (!existsSync(file)) writeFileSync(file, `# Workflow retro ledger\n\n${LEDGER_HEADER.join('\n')}\n`);
  const text = readFileSync(file, 'utf8');
  appendFileSync(file, `${text.endsWith('\n') ? '' : '\n'}${row}\n`);
}

function main() {
  const o = parseArgs(process.argv.slice(2));
  const dir = o.projectDir ?? join(homedir(), '.claude', 'projects', projectSlug(process.cwd()));
  if (!existsSync(dir)) throw new Error(`no Claude Code log folder ${dir}`);
  const id = resolveSession(dir, o.query);
  const report = buildReport(dir, id, { linked: o.linked, idleGap: o.idleGap });
  if (o.json) {
    const slim = { ...report, units: report.units.map(({ reads, spawns, ...u }) => u),
      root: { id: report.root.id, title: report.root.title } };
    process.stdout.write(`${JSON.stringify(slim, null, 2)}\n`);
  } else {
    process.stdout.write(`${renderMarkdown(report)}\n`);
  }
  if (o.ledger) {
    const row = ledgerRow(report, { note: o.note });
    appendLedger(o.ledger, row);
    process.stderr.write(`ledger: appended to ${o.ledger}\n`);
  }
}

if (process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href) {
  try { main(); } catch (e) { process.stderr.write(`retro: ${e.message}\n`); process.exit(1); }
}
