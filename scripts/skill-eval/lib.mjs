// Shared helpers for the skill-eval scripts. No dependencies beyond Node 22.
import { readFileSync, readdirSync, existsSync, statSync } from 'node:fs';
import { join } from 'node:path';

export function parseArgs(argv, spec) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith('--')) throw new Error(`unexpected argument: ${a}`);
    const key = a.slice(2);
    if (!(key in spec)) throw new Error(`unknown option --${key}`);
    if (spec[key] === 'flag') out[key] = true;
    else out[key] = argv[++i];
  }
  return out;
}

/** Splits a `---` front-matter block from the body (prompt.md, graders/*.md). */
export function splitFrontMatter(text) {
  const m = /^---\n([\s\S]*?)\n---\n?([\s\S]*)$/.exec(text);
  return m ? { front: m[1], body: m[2].trim() } : { front: '', body: text.trim() };
}

/** Case folders of a skill's evals/ directory, in the layout `claude plugin eval` reads. */
export function listCases(evalsDir) {
  return readdirSync(evalsDir)
    .filter((n) => statSync(join(evalsDir, n)).isDirectory() && existsSync(join(evalsDir, n, 'prompt.md')))
    .sort();
}

export function loadCase(evalsDir, name) {
  const dir = join(evalsDir, name);
  const prompt = splitFrontMatter(readFileSync(join(dir, 'prompt.md'), 'utf8')).body;
  const graderDir = join(dir, 'graders');
  const graders = readdirSync(graderDir)
    .filter((f) => f.endsWith('.md'))
    .sort()
    .map((f) => ({
      id: f.replace(/\.md$/, ''),
      text: splitFrontMatter(readFileSync(join(graderDir, f), 'utf8')).body,
    }));
  const checksPath = join(dir, 'checks.json');
  const checks = existsSync(checksPath) ? JSON.parse(readFileSync(checksPath, 'utf8')) : { checks: {} };
  return { name, dir, prompt, graders, checks };
}

/** Run directories of one case: <case>/<config>/outputs or <case>/<config>/run-N/outputs. */
export function listRunDirs(caseDir) {
  const runs = [];
  for (const config of readdirSync(caseDir)) {
    const cdir = join(caseDir, config);
    if (!statSync(cdir).isDirectory()) continue;
    if (existsSync(join(cdir, 'outputs'))) runs.push({ config, dir: cdir });
    for (const r of readdirSync(cdir)) {
      if (/^run-\d+$/.test(r) && existsSync(join(cdir, r, 'outputs'))) runs.push({ config, dir: join(cdir, r) });
    }
  }
  return runs;
}

/**
 * Practice "a comment with the expected behaviour before every assertion".
 * An expect statement passes when the nearest non-blank line above it is a comment, or the end of the
 * previous expect statement whose group already has a comment (a tight group shares one comment).
 * With { everyExpect: true } a group may not share: each expect needs its own comment directly above.
 */
export function commentBeforeExpect(source, { everyExpect = false } = {}) {
  const lines = source.split('\n');
  let last = 'other';
  let total = 0;
  const missing = [];
  for (let i = 0; i < lines.length; i++) {
    const t = lines[i].trim();
    if (t === '') continue;
    if (t.startsWith('//') || t.startsWith('*') || t.startsWith('/*') || t.endsWith('*/')) {
      last = 'comment';
      continue;
    }
    if (/\bexpect(\.(soft|poll))?\(/.test(t)) {
      total++;
      if (last !== 'comment' && (everyExpect || last !== 'expect')) missing.push(i + 1);
      let depth = 0;
      for (let j = i; j < lines.length; j++) {
        for (const ch of lines[j]) {
          if (ch === '(') depth++;
          else if (ch === ')') depth--;
        }
        if (depth <= 0) {
          i = j;
          break;
        }
      }
      last = 'expect';
      continue;
    }
    last = 'other';
  }
  return { total, missing };
}

/**
 * Applies one mutant ({ find, replace }) to a source text. The `find` text must occur exactly once,
 * so a mutant never silently hits the wrong place or nothing at all.
 */
export function applyMutant(source, mutant) {
  const count = source.split(mutant.find).length - 1;
  if (count !== 1) return { ok: false, reason: `find text occurs ${count} times, expected 1` };
  return { ok: true, text: source.replace(mutant.find, () => mutant.replace) };
}

export function regexCheck(source, check) {
  const re = (p) => new RegExp(p, check.flags ?? 'm');
  const failed = [];
  for (const p of check.all ?? []) if (!re(p).test(source)) failed.push(`missing /${p}/`);
  if (check.any?.length && !check.any.some((p) => re(p).test(source)))
    failed.push(`none of ${check.any.map((p) => `/${p}/`).join(', ')}`);
  for (const p of check.none ?? []) {
    const m = re(p).exec(source);
    if (m) failed.push(`forbidden /${p}/ at "${m[0].slice(0, 60)}"`);
  }
  return failed;
}

/** Extracts { passed, quote, reason } from a judge reply; cheap models wrap the JSON in fences or prose. */
export function parseVerdict(text) {
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start === -1 || end < start) return null;
  try {
    const v = JSON.parse(text.slice(start, end + 1));
    return typeof v.passed === 'boolean' && typeof v.quote === 'string' ? v : null;
  } catch {
    return null;
  }
}

/** A verdict counts only when its quote is really in the judged file (whitespace ignored). */
export function quoteFound(source, quote) {
  const norm = (s) => s.replace(/\s+/g, ' ').trim();
  return norm(quote).length >= 8 && norm(source).includes(norm(quote));
}
