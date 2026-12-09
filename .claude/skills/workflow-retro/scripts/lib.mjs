// Pure helpers for retro.mjs: parse Claude Code session logs (jsonl) into metrics. No I/O here.
// Log records are data: only counts, timestamps, model ids, tool names, Agent descriptions and Read paths
// leave this module. Prompts, tool inputs and tool outputs are never copied into the result.

// USD per million tokens. Source: the bundled `claude-api` skill of Claude Code 2.1.335
// (SKILL.md "Current Models (cached: 2026-11-03)", shared/models.md, shared/prompt-caching.md "Economics").
// Cache writes are 1.25x input (5-minute TTL) and 2x input (1-hour TTL). Cache reads are 0.1x input unless the
// source names another rate. Fast mode is 2x on the models in FAST_2X. A model that is not here costs `unknown`.
// Update this table and PRICES_SOURCE together; never guess a price.
export const PRICES_SOURCE = 'claude-api skill (Claude Code 2.1.335), model table cached 2026-11-03';
const p = (input, output, cacheRead) => ({ input, output, cacheRead, write5m: input * 1.25, write1h: input * 2 });
export const PRICES = {
  'claude-fable-5-2': p(8, 40, 0.2),
  'claude-mythos-5-2': p(8, 40, 0.2),
  'claude-fable-5-1': p(10, 50, 0.25),
  'claude-mythos-5-1': p(10, 50, 0.25),
  'claude-fable-5': p(10, 50, 1),
  'claude-opus-5-5': p(4, 20, 0.2),
  'claude-opus-5': p(5, 25, 0.5),
  'claude-opus-4-8': p(5, 25, 0.5),
  'claude-opus-4-7': p(5, 25, 0.5),
  'claude-opus-4-6': p(5, 25, 0.5),
  'claude-sonnet-5-5': p(2, 10, 0.1),
  'claude-sonnet-5': p(2, 10, 0.2),
  'claude-sonnet-4-6': p(3, 15, 0.3),
  // Haiku 5.5: prompts up to 100K tokens; longer prompts cost more and are not modelled here.
  'claude-haiku-5-5': p(0.1, 0.5, 0.01),
  'claude-haiku-4-5': p(1, 5, 0.1),
};
const FAST_2X = new Set(['claude-opus-5-5', 'claude-fable-5-2', 'claude-mythos-5-2']);

/** Strip a date or context suffix (`claude-opus-5-5[1m]`, `-20260101`) so the price table matches. */
export function baseModel(model) {
  return String(model ?? '').replace(/\[.*\]$/, '').replace(/-\d{8}$/, '');
}

/** Cost of one request in USD, or null when the model or speed has no known price. */
export function requestCost(model, u, speed = 'standard') {
  const price = PRICES[baseModel(model)];
  if (!price) return null;
  let mult = 1;
  if (speed === 'fast') {
    if (!FAST_2X.has(baseModel(model))) return null;
    mult = 2;
  }
  const w1h = u.cacheWrite1h ?? 0;
  const w5m = (u.cacheWrite ?? 0) - w1h;
  const usd = (u.input * price.input + u.output * price.output + u.cacheRead * price.cacheRead
    + w5m * price.write5m + w1h * price.write1h) / 1e6;
  return usd * mult;
}

export function parseJsonl(text) {
  const out = [];
  for (const line of String(text).split('\n')) {
    if (!line.trim()) continue;
    try { out.push(JSON.parse(line)); } catch { /* a truncated last line of a live session */ }
  }
  return out;
}

const AGENT_TOOLS = new Set(['Agent', 'Task']);

/**
 * Metrics of one log (a main session or one subagent).
 * Streaming writes one assistant record per content block, all with the same message.id and the same usage,
 * so usage is counted once per message.id and tool_use blocks once per tool_use id.
 */
export function analyzeRecords(records, { idleGapSec = 300, seen = new Set() } = {}) {
  const requests = new Map();
  const toolUses = new Map();
  const toolErrors = new Set();
  const times = [];
  let compactions = 0;
  let toolResultChars = 0;
  let title = null;
  let copied = 0;

  for (const r of records) {
    if (r.timestamp && (r.type === 'assistant' || r.type === 'user')) {
      const t = Date.parse(r.timestamp);
      if (!Number.isNaN(t)) times.push(t);
    }
    if (r.type === 'system' && r.subtype === 'compact_boundary') compactions++;
    if (r.type === 'custom-title' && r.customTitle) title = r.customTitle;
    else if (r.type === 'agent-name' && r.agentName && !title) title = r.agentName;

    if (r.type === 'assistant' && r.message) {
      const m = r.message;
      const id = m.id ?? r.requestId ?? r.uuid;
      if (m.model && m.model !== '<synthetic>' && m.usage && !requests.has(id) && seen.has(id)) copied++;
      else if (m.model && m.model !== '<synthetic>' && m.usage && !requests.has(id)) {
        seen.add(id);
        const u = m.usage;
        requests.set(id, {
          model: m.model,
          speed: u.speed ?? 'standard',
          ts: Date.parse(r.timestamp),
          input: u.input_tokens ?? 0,
          output: u.output_tokens ?? 0,
          cacheRead: u.cache_read_input_tokens ?? 0,
          cacheWrite: u.cache_creation_input_tokens ?? 0,
          cacheWrite1h: u.cache_creation?.ephemeral_1h_input_tokens ?? 0,
        });
      }
      for (const c of Array.isArray(m.content) ? m.content : []) {
        if (c?.type !== 'tool_use' || toolUses.has(c.id)) continue;
        const inp = c.input ?? {};
        toolUses.set(c.id, {
          id: c.id,
          name: c.name,
          msgId: id,
          ts: Date.parse(r.timestamp),
          readPath: c.name === 'Read' && typeof inp.file_path === 'string' ? inp.file_path : null,
          // A skill with a forked context also runs as a subagent; its meta names no toolUseId.
          agent: AGENT_TOOLS.has(c.name)
            ? { type: inp.subagent_type ?? 'general-purpose', description: String(inp.description ?? '').slice(0, 80),
              background: Boolean(inp.run_in_background) }
            : c.name === 'Skill' && typeof inp.skill === 'string'
              ? { type: 'skill', description: `/${inp.skill}`.slice(0, 80), background: false }
              : null,
        });
      }
    }
    if (r.type === 'user' && Array.isArray(r.message?.content)) {
      for (const c of r.message.content) {
        if (c?.type !== 'tool_result') continue;
        if (c.is_error) toolErrors.add(c.tool_use_id);
        toolResultChars += contentChars(c.content);
      }
    }
  }

  times.sort((a, b) => a - b);
  let active = 0;
  for (let i = 1; i < times.length; i++) {
    const gap = times[i] - times[i - 1];
    if (gap <= idleGapSec * 1000) active += gap;
  }

  const tokens = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 };
  let cost = 0;
  let costKnown = true;
  let peakContext = 0;
  const models = {};
  const unpriced = new Set();
  for (const q of requests.values()) {
    for (const k of Object.keys(tokens)) tokens[k] += q[k];
    peakContext = Math.max(peakContext, q.input + q.cacheRead + q.cacheWrite);
    models[q.model] = (models[q.model] ?? 0) + 1;
    const c = requestCost(q.model, q, q.speed);
    if (c === null) { costKnown = false; unpriced.add(q.model); } else cost += c;
  }

  const tools = {};
  const perMsg = new Map();
  for (const t of toolUses.values()) {
    tools[t.name] = (tools[t.name] ?? 0) + 1;
    perMsg.set(t.msgId, (perMsg.get(t.msgId) ?? 0) + 1);
  }

  return {
    title,
    start: times[0] ?? null,
    end: times.at(-1) ?? null,
    wallMs: times.length ? times.at(-1) - times[0] : 0,
    activeMs: active,
    requests: requests.size,
    tokens,
    cost: costKnown ? cost : null,
    costPartial: cost,
    unpriced: [...unpriced],
    models,
    peakContext,
    toolCalls: toolUses.size,
    tools,
    toolErrors: toolErrors.size,
    parallelToolBatches: [...perMsg.values()].filter((n) => n > 1).length,
    toolResultChars,
    compactions,
    copiedRequests: copied,
    reads: [...toolUses.values()].filter((t) => t.readPath).map((t) => t.readPath),
    spawns: [...toolUses.values()].filter((t) => t.agent).map((t) => ({ toolUseId: t.id, ts: t.ts, ...t.agent })),
  };
}

function contentChars(content) {
  if (typeof content === 'string') return content.length;
  if (!Array.isArray(content)) return 0;
  return content.reduce((n, b) => n + (typeof b?.text === 'string' ? b.text.length : 0), 0);
}

/** Highest number of [start, end] intervals open at the same moment. */
export function maxConcurrency(intervals) {
  const ev = [];
  for (const [s, e] of intervals) {
    if (s == null || e == null) continue;
    ev.push([s, 1], [Math.max(e, s), -1]);
  }
  ev.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  let cur = 0;
  let max = 0;
  for (const [, d] of ev) { cur += d; max = Math.max(max, cur); }
  return max;
}

/**
 * The session that launched `sessionId`, from its `derived-from` records (they can sit anywhere in the file and
 * list several relations: fork, compact, clear, resume, launch). Only `via: launch` counts as a linked session;
 * a fork (a "btw" side chat) copies its parent's history, so a session that is also a fork of that parent is skipped.
 */
export function launchedBy(records, sessionId) {
  let parent = null;
  const forkedFrom = new Set();
  for (const r of records) {
    if (r?.type !== 'derived-from') continue;
    for (const s of r.sessions ?? []) {
      if (s.via === 'fork') forkedFrom.add(s.id);
      if (s.via === 'launch' && (s.started ?? r.sessionId) === sessionId && s.id !== sessionId) parent ??= s.id;
    }
  }
  return parent && !forkedFrom.has(parent) ? parent : null;
}

export function sumTokens(units) {
  const t = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 };
  for (const u of units) for (const k of Object.keys(t)) t[k] += u.tokens[k];
  return t;
}

/** Files Read by two or more units, and units that Read one file three or more times. */
export function duplicateReads(units, rel = (p) => p) {
  const byFile = new Map();
  const repeats = [];
  for (const u of units) {
    const counts = new Map();
    for (const f of u.reads) counts.set(f, (counts.get(f) ?? 0) + 1);
    for (const [f, n] of counts) {
      if (!byFile.has(f)) byFile.set(f, new Set());
      byFile.get(f).add(u.label);
      if (n >= 3) repeats.push({ unit: u.label, file: rel(f), times: n });
    }
  }
  const shared = [...byFile].filter(([, s]) => s.size >= 2)
    .map(([f, s]) => ({ file: rel(f), units: [...s] }))
    .sort((a, b) => b.units.length - a.units.length);
  return { shared, repeats };
}

/**
 * Deterministic signals for the recommendations. Each names the evidence; the skill turns them into actions.
 * Thresholds are starting points, tune them in one place.
 */
export const THRESHOLDS = {
  sharedReadUnits: 3, peakContextSession: 300_000, peakContextAgent: 200_000, busyToolCalls: 30, toolCalls: 80, errorRate: 0.15, minRequests: 5, cacheHit: 0.6,
  parallel: 4, idleShare: 0.5,
};
export function signals(report, th = THRESHOLDS) {
  const out = [];
  for (const d of report.duplicates.shared.filter((x) => x.units.length >= th.sharedReadUnits)) {
    out.push({ kind: 'preload-shared-file', evidence: `${d.file} read by ${d.units.length} agents` });
  }
  for (const d of report.duplicates.repeats) {
    out.push({ kind: 'duplicate-context', evidence: `${d.unit} read ${d.file} ${d.times} times` });
  }
  for (const u of report.units) {
    const peak = u.kind === 'subagent' ? th.peakContextAgent : th.peakContextSession;
    if ((u.peakContext >= peak && u.toolCalls >= th.busyToolCalls) || u.toolCalls >= th.toolCalls || u.compactions > 0) {
      out.push({ kind: 'split-overloaded-role',
        evidence: `${u.label}: peak context ${u.peakContext}, ${u.toolCalls} tool calls, ${u.compactions} compactions` });
    }
    if (u.toolCalls >= 5 && u.toolErrors / u.toolCalls >= th.errorRate) {
      out.push({ kind: 'tool-friction', evidence: `${u.label}: ${u.toolErrors}/${u.toolCalls} tool calls failed` });
    }
    const inTotal = u.tokens.input + u.tokens.cacheRead + u.tokens.cacheWrite;
    if (u.requests >= th.minRequests && inTotal > 0 && u.tokens.cacheRead / inTotal < th.cacheHit) {
      out.push({ kind: 'low-cache-hit',
        evidence: `${u.label}: cache read ${Math.round((100 * u.tokens.cacheRead) / inTotal)}% of input` });
    }
  }
  if (report.parallel.maxAgents >= th.parallel) {
    out.push({ kind: 'reduce-parallelism',
      evidence: `${report.parallel.maxAgents} subagents at once; each warms its own cache (${report.parallel.childCacheWrite} cache-write tokens in subagents)` });
  }
  const root = report.units[0];
  if (root && root.wallMs > 0 && 1 - root.activeMs / root.wallMs >= th.idleShare) {
    out.push({ kind: 'idle-time', evidence: `${root.label}: active ${fmtDur(root.activeMs)} of ${fmtDur(root.wallMs)} wall (waits on the user or background work)` });
  }
  return out;
}

export function fmtTok(n) {
  if (n >= 1e6) return `${(n / 1e6).toFixed(2)}M`;
  if (n >= 1e3) return `${(n / 1e3).toFixed(1)}k`;
  return String(n);
}
export function fmtUsd(n) {
  return n == null ? 'unknown' : `$${n.toFixed(2)}`;
}
export function fmtDur(ms) {
  const s = Math.round(ms / 1000);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return h ? `${h}h${String(m).padStart(2, '0')}m` : `${m}m${String(s % 60).padStart(2, '0')}s`;
}

/** Claude Code's project folder name for a cwd: every non-alphanumeric character becomes `-`. */
export function projectSlug(cwd) {
  return cwd.replace(/[^A-Za-z0-9]/g, '-');
}

export const LEDGER_HEADER = [
  '| Date | Session | Title | Mode | Sessions | Agents | Requests | Tool calls | Input | Cache read | Cache write | Output | Cost (API est.) | Wall | Active | Max parallel | Top action |',
  '|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|',
];

const cell = (s) => String(s ?? '').replace(/\|/g, '/').replace(/\s+/g, ' ').trim();

export function ledgerRow(report, { note = '', date } = {}) {
  const t = report.totals;
  return `| ${[
    date ?? new Date(report.root.start ?? Date.now()).toISOString().slice(0, 10),
    report.root.id.slice(0, 8),
    cell(report.root.title ?? '').slice(0, 40),
    report.mode,
    report.counts.sessions,
    report.counts.agents,
    t.requests,
    t.toolCalls,
    fmtTok(t.tokens.input),
    fmtTok(t.tokens.cacheRead),
    fmtTok(t.tokens.cacheWrite),
    fmtTok(t.tokens.output),
    t.cost == null ? `unknown (≥${fmtUsd(t.costPartial)})` : fmtUsd(t.cost),
    fmtDur(t.wallMs),
    fmtDur(report.root.activeMs),
    report.parallel.maxAgents,
    cell(note).slice(0, 120),
  ].join(' | ')} |`;
}
