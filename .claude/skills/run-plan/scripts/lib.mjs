// Pure helpers shared by the /sdd and /run-plan scripts. No I/O here, so everything is unit-tested.

/** A feature folder name: `<YYYY-MM-DD>-<kebab-case>`. */
export const FEATURE_SLUG = /^\d{4}-\d{2}-\d{2}-[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** The feature folder of a spec or plan path (`specs/<slug>/spec.md`), or null. */
export function slugOf(path) {
  const m = /(?:^|\/)specs\/(\d{4}-\d{2}-\d{2}-[a-z0-9]+(?:-[a-z0-9]+)*)(?:\/|$)/.exec(path);
  return m ? m[1] : null;
}

/** `kebab-case` of free text, for a new feature folder. */
export function kebab(text, max = 40) {
  const words = text.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().split(/\s+/).filter(Boolean);
  let out = '';
  for (const w of words) {
    const next = out ? `${out}-${w}` : w;
    if (next.length > max) break;
    out = next;
  }
  return out || 'feature';
}

/** Value of a `Key: value` header line, or null. */
export function headerValue(text, key) {
  const m = new RegExp(`^\\**${key}:?\\**:?\\s*(.+)$`, 'mi').exec(text);
  return m ? m[1].trim().replace(/^\*+|\*+$/g, '').trim() : null;
}

const ID_DEF = /^\s*(?:[-*]\s+)?(?:#{1,6}\s+)?\**((?:AC|NFR)-\d+)\**\s*(?:[:.—–-]|\|)/;

/**
 * Criteria a spec defines: a line that starts with the id (as a bullet, heading, bold text or table cell is
 * fine) followed by `:`, `.`, a dash or a cell border. `removed` ones are listed apart.
 */
export function specIds(text) {
  const active = new Set();
  const removed = new Set();
  for (const raw of text.split('\n')) {
    const line = raw.replace(/^\s*\|\s*/, '');
    const m = ID_DEF.exec(line);
    if (!m) continue;
    const rest = line.slice(m[0].length);
    if (/^\s*\**removed\b/i.test(rest)) removed.add(m[1]);
    else active.add(m[1]);
  }
  for (const id of removed) active.delete(id);
  return { ids: [...active].sort(idOrder), removed: [...removed].sort(idOrder) };
}

/** AC before NFR, then by number. */
export function idOrder(a, b) {
  const [ka, na] = a.split('-');
  const [kb, nb] = b.split('-');
  return ka === kb ? Number(na) - Number(nb) : ka < kb ? -1 : 1;
}

const ids = (text) => [...new Set(text.match(/\b(?:AC|NFR)-\d+\b/g) ?? [])];

/** Sections of a markdown document by `### `/`## ` heading (lower-cased title → body). */
export function sections(text) {
  const out = {};
  let title = '';
  for (const line of text.split('\n')) {
    const h = /^#{2,3}\s+(.+?)\s*$/.exec(line);
    if (h) {
      title = h[1].toLowerCase();
      out[title] = '';
    } else out[title] = (out[title] ?? '') + line + '\n';
  }
  return out;
}

const section = (all, prefix) => Object.entries(all).find(([t]) => t.startsWith(prefix))?.[1] ?? '';

/** Steps of a plan: number, `covers:` ids and the files line. */
export function planSteps(text) {
  const body = section(sections(text), 'steps');
  const steps = [];
  let current = null;
  for (const line of body.split('\n')) {
    const s = /^(\d+)\.\s+(.*)$/.exec(line);
    if (s) {
      current = { n: Number(s[1]), action: s[2].trim(), covers: [], files: '' };
      steps.push(current);
      continue;
    }
    if (!current) continue;
    const covers = /^\s+covers:\s*(.*)$/.exec(line);
    if (covers) current.covers = ids(covers[1]);
    const files = /^\s+files:\s*(.*)$/.exec(line);
    if (files) current.files = files[1].trim();
  }
  return steps;
}

/** Rows of the first markdown table in `body`, as arrays of trimmed cells (header and rule rows dropped). */
export function tableRows(body) {
  const rows = [];
  let seenHeader = false;
  for (const line of body.split('\n')) {
    if (!/^\s*\|/.test(line)) {
      if (rows.length || seenHeader) break;
      continue;
    }
    const cells = line.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim());
    if (cells.every((c) => /^:?-{2,}:?$/.test(c))) continue;
    if (!seenHeader) {
      seenHeader = true;
      continue;
    }
    rows.push(cells);
  }
  return rows;
}

/** Commit groups from the plan's `### Commit plan` table. */
export function commitGroups(text) {
  return tableRows(section(sections(text), 'commit plan')).map(([group, steps = '', pkg = '', message = '', beside = '']) => ({
    group,
    steps: (steps.match(/\d+/g) ?? []).map(Number),
    package: pkg,
    message,
    beside: /^none$/i.test(beside) ? [] : beside.split(/[,\s]+/).filter(Boolean),
  }));
}

/** V0: does the plan cover every criterion of the spec? No model involved. */
export function coverage(specText, planText) {
  const { ids: specList, removed } = specIds(specText);
  const steps = planSteps(planText);
  const covered = new Set(steps.flatMap((s) => s.covers));
  const traced = new Set(tableRows(section(sections(planText), 'traceability')).flatMap((r) => ids(r[0] ?? '')));
  const groups = commitGroups(planText);
  const grouped = new Set(groups.flatMap((g) => g.steps));
  const known = new Set(specList);
  const problems = [];
  const specStatus = headerValue(specText, 'Status');
  const planStatus = headerValue(planText, 'Status');
  if (!/^approved\b/i.test(specStatus ?? '')) problems.push(`spec Status is "${specStatus ?? 'missing'}", not approved`);
  if (!/^ready\b/i.test(planStatus ?? '')) problems.push(`plan Status is "${planStatus ?? 'missing'}", not ready`);
  const open = (specText.match(/\[NEEDS CLARIFICATION/g) ?? []).length;
  if (open) problems.push(`spec has ${open} open [NEEDS CLARIFICATION] marker(s)`);
  if (!specList.length) problems.push('spec defines no AC-NN or NFR-NN criteria');
  if (!steps.length) problems.push('plan has no numbered steps under "### Steps"');
  for (const id of specList) {
    if (!covered.has(id)) problems.push(`${id} is covered by no step`);
    if (!traced.has(id)) problems.push(`${id} is missing from the plan's Traceability table`);
  }
  for (const s of steps) {
    if (!s.covers.length) problems.push(`step ${s.n} has no covers: line`);
    for (const id of s.covers) {
      if (removed.includes(id)) problems.push(`step ${s.n} covers removed ${id}`);
      else if (!known.has(id)) problems.push(`step ${s.n} covers ${id}, which the spec does not define`);
    }
    if (groups.length && !grouped.has(s.n)) problems.push(`step ${s.n} is in no commit group`);
  }
  if (!groups.length) problems.push('plan has no "### Commit plan" table');
  return { ok: problems.length === 0, specIds: specList, removed, steps: steps.length, groups, problems };
}

/** Packages a list of changed paths touches; a reviewer-core change also needs the server checks. */
export function packagesOf(paths) {
  const known = ['server', 'client', 'reviewer-core', 'e2e', 'mcp-server'];
  const out = new Set();
  for (const p of paths) {
    const top = p.split('/')[0];
    if (known.includes(top) && !p.startsWith('server/clones/')) out.add(top);
  }
  if (out.has('reviewer-core')) out.add('server');
  return known.filter((k) => out.has(k));
}

const SAFE_DB = 'postgres://devdigest:devdigest@127.0.0.1:1/devdigest';

/**
 * Checks per package. `kind`: `baseline` (unit lane + typecheck), `evidence` (everything a reviewer and the
 * verifier need), `it` and `e2e` are added to evidence on request.
 */
export function checksFor(pkg, kind, { base = 'HEAD', it = false } = {}) {
  const env = { DATABASE_URL: SAFE_DB };
  const c = (name, cwd, cmd, extra = {}) => ({ name: `${pkg}:${name}`, cwd, cmd, env, ...extra });
  const unitOnly = kind === 'baseline';
  switch (pkg) {
    case 'server': {
      const list = [
        c('typecheck', 'server', 'pnpm typecheck'),
        c('unit', 'server', "pnpm exec vitest run --exclude '**/*.it.test.ts' --reporter=dot --silent"),
      ];
      if (unitOnly) return list;
      list.push(c('arch-check', 'server', 'pnpm arch:check'));
      list.push(c('check-layers', '.', `node .claude/skills/onion-architecture/scripts/check-layers.mjs --base ${base}`));
      list.push(c('shared-diff', '.', `git diff --stat ${base} -- server/src/vendor/shared client/src/vendor/shared`));
      if (it) list.push(c('integration', 'server', 'pnpm exec vitest run .it.test --reporter=dot', { docker: true, timeoutMs: 30 * 60_000 }));
      return list;
    }
    case 'client': {
      const list = [c('typecheck', 'client', 'pnpm typecheck'), c('unit', 'client', 'pnpm test --reporter=dot --silent')];
      if (!unitOnly) list.push(c('architecture-tests', 'client', 'pnpm test src/lib/architecture.test.ts src/lib/shared-imports.test.ts'));
      return list;
    }
    case 'reviewer-core':
      return [c('typecheck', 'reviewer-core', 'npm run typecheck'), c('unit', 'reviewer-core', 'npm test -- --reporter=dot')];
    case 'mcp-server':
      return [c('typecheck', 'mcp-server', 'npm run typecheck'), c('unit', 'mcp-server', 'npm test -- --reporter=dot')];
    case 'e2e':
      return [c('typecheck', 'e2e', 'npm run typecheck')];
    default:
      return [];
  }
}

export const FIX_STATUSES = ['open', 'fix', 'pre-existing', 'disputed', 'wontfix', 'closed'];

/** Rows of `fixes.md`: `| id | source | status | where | summary |`. */
export function parseFixes(text) {
  return tableRows(text).map(([id = '', source = '', status = '', where = '', summary = '']) => ({
    id, source, status: status.toLowerCase(), where, summary,
  }));
}

/** Problems in a fixes table: unknown status, duplicate or malformed id. */
export function fixesProblems(rows) {
  const problems = [];
  const seen = new Set();
  for (const r of rows) {
    if (!/^(ARCH|SEC|GAP)-[A-Za-z0-9.-]+$/.test(r.id)) problems.push(`bad id "${r.id}"`);
    if (seen.has(r.id)) problems.push(`duplicate id ${r.id}`);
    seen.add(r.id);
    if (!FIX_STATUSES.includes(r.status)) problems.push(`${r.id}: unknown status "${r.status}"`);
  }
  return problems;
}

/**
 * What the fix loop does next. `history`: earlier rounds as `{ round, open: [ids], closed: [ids] }`.
 * Returns `{ action: 'done' | 'triage' | 'ask' | 'fix' | 'stop', reason, open, disputed }`.
 */
export function fixDecision(rows, history, maxRounds = 3) {
  const open = rows.filter((r) => r.status === 'open').map((r) => r.id);
  const toFix = rows.filter((r) => r.status === 'fix').map((r) => r.id);
  const disputed = rows.filter((r) => r.status === 'disputed').map((r) => r.id);
  const active = [...open, ...toFix];
  const closedBefore = new Set(history.flatMap((h) => h.closed ?? []));
  const reopened = active.filter((id) => closedBefore.has(id));
  const done = history.length;
  const last = history.at(-1);
  if (reopened.length) return { action: 'stop', reason: `reopened after a fix: ${reopened.join(', ')}`, open: active, disputed };
  if (open.length) return { action: 'triage', reason: `${open.length} row(s) still need triage (status open)`, open: active, disputed };
  if (disputed.length) return { action: 'ask', reason: `the user decides ${disputed.join(', ')}`, open: active, disputed };
  if (!toFix.length) return { action: 'done', reason: 'no row left to fix', open: [], disputed };
  if (done >= maxRounds) return { action: 'stop', reason: `${done} fix round(s) done, the limit is ${maxRounds}`, open: active, disputed };
  if (last && toFix.length >= last.open.length) {
    return { action: 'stop', reason: `no progress: ${toFix.length} to fix now, ${last.open.length} after round ${last.round}`, open: active, disputed };
  }
  return { action: 'fix', reason: `round ${done + 1}: fix ${toFix.join(', ')}`, open: active, disputed };
}
