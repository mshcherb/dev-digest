#!/usr/bin/env node
// CLI for the /sdd and /run-plan skills. Run from the repository root:
//   node .claude/skills/run-plan/scripts/sdd.mjs <command> …
// Commands
//   init <slug> [--spec <path>] [--req <path>] [--design <path>]… [--mode single|multi] [--e2e <flow>]
//        [--max-fix-rounds N] [--skip-xreview] [--with-tests] [--verify-early]
//                                                     create .claude/agent-runs/<slug>/state.json
//   state <slug> [key=value …]                        print the state, or set top-level keys (JSON values allowed)
//   stage <slug> <stage>                              record the current stage
//   commit <slug> <kind> <sha>                        record a commit of the run (spec, plan, group, tests, fix, verify, docs)
//   preflight [<spec.md>]                             branch, clean tree, tools; spec status when given
//   coverage <spec.md> <plan.md>                      V0: every AC/NFR covered by a step, traced and in a commit group
//   checks <slug> baseline|evidence [--packages a,b|auto] [--base <ref>] [--delta <ref>] [--it] [--e2e <flows>]
//          [--label <name>]                           run the checks into logs and write a summary; evidence
//                                                     also writes evidence.md, diff.patch and, after a fix
//                                                     round, delta.patch against the round's start HEAD
//   fixes <slug> [--max-rounds N] [--start-round]     validate fixes.md and say what the fix loop does next
// Every command prints JSON on stdout. Exit 0 = ok, 1 = the check found problems, 2 = usage or crash.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import {
  FEATURE_SLUG, checksFor, coverage, fixDecision, fixesProblems, headerValue, packagesOf, parseFixes,
} from './lib.mjs';

const root = process.cwd();
const runDir = (slug) => join(root, '.claude', 'agent-runs', slug);
const statePath = (slug) => join(runDir(slug), 'state.json');
const out = (value, code = 0) => {
  process.stdout.write(`${JSON.stringify(value, null, 2)}\n`);
  process.exit(code);
};
const fail = (message) => out({ error: message }, 2);

function sh(cmd, args, opts = {}) {
  const r = spawnSync(cmd, args, { cwd: root, encoding: 'utf8', ...opts });
  return { code: r.status ?? 1, stdout: (r.stdout ?? '').trim(), stderr: (r.stderr ?? '').trim() };
}

/** PATH with the newest nvm Node first when pnpm is not on PATH (non-interactive shells, see root CLAUDE.md). */
function toolPath() {
  if (sh('sh', ['-c', 'command -v pnpm']).code === 0) return process.env.PATH;
  const dir = join(homedir(), '.nvm', 'versions', 'node');
  if (!existsSync(dir)) return process.env.PATH;
  const latest = readdirSync(dir).sort((a, b) => a.localeCompare(b, undefined, { numeric: true })).at(-1);
  return latest ? `${join(dir, latest, 'bin')}:${process.env.PATH}` : process.env.PATH;
}

function flags(args) {
  const opts = { _: [] };
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (!a.startsWith('--')) {
      opts._.push(a);
      continue;
    }
    const key = a.slice(2);
    const next = args[i + 1];
    const value = next === undefined || next.startsWith('--') ? true : (i++, next);
    if (key === 'design') (opts.design ??= []).push(value);
    else opts[key] = value;
  }
  return opts;
}

function readState(slug) {
  if (!existsSync(statePath(slug))) fail(`no run state for ${slug}: run "init" first`);
  return JSON.parse(readFileSync(statePath(slug), 'utf8'));
}
function writeState(slug, state) {
  state.updated = new Date().toISOString();
  writeFileSync(statePath(slug), `${JSON.stringify(state, null, 2)}\n`);
  return state;
}

const commands = {
  init(args) {
    const o = flags(args);
    const slug = o._[0];
    if (!FEATURE_SLUG.test(slug ?? '')) fail('slug must be <YYYY-MM-DD>-<kebab-case>');
    if (existsSync(statePath(slug))) fail(`state exists for ${slug}: use "state" or resume`);
    mkdirSync(runDir(slug), { recursive: true });
    const branch = sh('git', ['branch', '--show-current']).stdout;
    out(writeState(slug, {
      slug,
      folder: `specs/${slug}`,
      branch,
      startHead: sh('git', ['rev-parse', 'HEAD']).stdout,
      created: new Date().toISOString(),
      stage: 'preflight',
      inputs: { spec: o.spec ?? null, req: o.req ?? null, design: o.design ?? [] },
      limits: {
        mode: o.mode ?? null,
        e2e: o.e2e ?? null,
        maxFixRounds: Number(o['max-fix-rounds'] ?? 3),
        maxParallel: 2,
        skipXreview: o['skip-xreview'] === true,
        withTests: o['with-tests'] === true,
        verifyEarly: o['verify-early'] === true,
      },
      commits: [],
      fixRounds: [],
      agents: [],
      stages: [],
    }));
  },

  state(args) {
    const [slug, ...pairs] = args;
    const state = readState(slug);
    for (const pair of pairs) {
      const at = pair.indexOf('=');
      if (at < 1) fail(`expected key=value, got ${pair}`);
      const raw = pair.slice(at + 1);
      let value;
      try {
        value = JSON.parse(raw);
      } catch {
        value = raw;
      }
      state[pair.slice(0, at)] = value;
    }
    out(pairs.length ? writeState(slug, state) : state);
  },

  stage(args) {
    const [slug, stage] = args;
    if (!stage) fail('stage <slug> <stage>');
    const state = readState(slug);
    state.stage = stage;
    state.stages.push({ stage, at: new Date().toISOString() });
    out(writeState(slug, state));
  },

  commit(args) {
    const [slug, kind, sha] = args;
    if (!sha) fail('commit <slug> <kind> <sha>');
    const state = readState(slug);
    const subject = sh('git', ['log', '-1', '--format=%s', sha]);
    if (subject.code !== 0) fail(`unknown commit ${sha}`);
    state.commits.push({ kind, sha: sh('git', ['rev-parse', '--short', sha]).stdout, subject: subject.stdout });
    if (kind === 'plan') state.planCommit = sh('git', ['rev-parse', sha]).stdout;
    out(writeState(slug, state));
  },

  preflight(args) {
    const problems = [];
    const branch = sh('git', ['branch', '--show-current']).stdout;
    if (!branch) problems.push('detached HEAD: check out a branch');
    if (['main', 'master'].includes(branch)) problems.push(`on ${branch}: create a feature branch first`);
    const dirty = sh('git', ['status', '--porcelain']).stdout;
    if (dirty) problems.push(`working tree not clean:\n${dirty.split('\n').slice(0, 15).join('\n')}`);
    const PATH = toolPath();
    for (const tool of ['node', 'pnpm', 'npm']) {
      if (spawnSync('sh', ['-c', `command -v ${tool}`], { env: { ...process.env, PATH } }).status !== 0) {
        problems.push(`${tool} not found (nvm PATH, see root CLAUDE.md)`);
      }
    }
    const docker = spawnSync('docker', ['info'], { encoding: 'utf8', timeout: 15_000 }).status === 0;
    let spec = null;
    if (args[0]) {
      if (!existsSync(args[0])) problems.push(`no spec at ${args[0]}`);
      else {
        const text = readFileSync(args[0], 'utf8');
        spec = {
          path: args[0],
          status: headerValue(text, 'Status'),
          specId: headerValue(text, 'Spec ID'),
          openMarkers: (text.match(/\[NEEDS CLARIFICATION/g) ?? []).length,
        };
      }
    }
    out({ ok: problems.length === 0, branch, head: sh('git', ['rev-parse', '--short', 'HEAD']).stdout, docker, spec, problems },
      problems.length ? 1 : 0);
  },

  coverage(args) {
    const [spec, plan] = args;
    if (!spec || !plan || !existsSync(spec) || !existsSync(plan)) fail('coverage <spec.md> <plan.md>');
    const result = coverage(readFileSync(spec, 'utf8'), readFileSync(plan, 'utf8'));
    out(result, result.ok ? 0 : 1);
  },

  checks(args) {
    const o = flags(args);
    const [slug, kind] = o._;
    if (!['baseline', 'evidence'].includes(kind)) fail('checks <slug> baseline|evidence');
    const state = existsSync(statePath(slug)) ? readState(slug) : null;
    const base = o.base ?? state?.planCommit ?? 'HEAD';
    const changed = [
      ...sh('git', ['diff', '--name-only', base]).stdout.split('\n'),
      ...sh('git', ['ls-files', '--others', '--exclude-standard']).stdout.split('\n'),
    ].filter(Boolean);
    const packages = !o.packages || o.packages === 'auto' ? packagesOf(changed) : String(o.packages).split(',');
    const label = o.label ?? (kind === 'baseline' ? 'baseline' : `evidence-${(state?.fixRounds.length ?? 0)}`);
    const dir = join(runDir(slug), label);
    mkdirSync(dir, { recursive: true });
    const PATH = toolPath();
    const docker = spawnSync('docker', ['info'], { timeout: 15_000 }).status === 0;
    const list = packages.flatMap((p) => checksFor(p, kind, { base, it: Boolean(o.it) }));
    if (kind === 'evidence' && o.e2e) {
      list.push({ name: 'e2e:flows', cwd: '.', cmd: './scripts/e2e.sh', env: { E2E_ONLY: String(o.e2e) }, timeoutMs: 30 * 60_000 });
    }
    const results = [];
    for (const check of list) {
      const log = join(dir, `${check.name.replace(/[^a-z0-9-]+/gi, '_')}.log`);
      if (check.docker && !docker) {
        results.push({ name: check.name, cmd: check.cmd, exit: null, verdict: 'skipped', reason: 'Docker not available', log: null });
        continue;
      }
      const r = spawnSync('sh', ['-c', check.cmd], {
        cwd: join(root, check.cwd), encoding: 'utf8', timeout: check.timeoutMs ?? 15 * 60_000,
        env: { ...process.env, PATH, ...check.env }, maxBuffer: 256 * 1024 * 1024,
      });
      const text = `$ (cd ${check.cwd} && ${check.cmd})\n${r.stdout ?? ''}${r.stderr ?? ''}`;
      writeFileSync(log, text);
      const exit = r.status ?? (r.error ? -1 : null);
      results.push({
        name: check.name, cmd: check.cmd, exit, verdict: exit === 0 ? 'pass' : r.error?.code === 'ETIMEDOUT' ? 'timeout' : 'fail',
        log: log.slice(root.length + 1), tail: text.trimEnd().split('\n').slice(-12).join('\n'),
      });
    }
    const delta = o.delta ?? (kind === 'evidence' ? state?.fixRounds.at(-1)?.head : null) ?? null;
    if (kind === 'evidence') writeEvidence(dir, { base, delta, packages, results, slug, state });
    const failed = results.filter((r) => r.verdict === 'fail' || r.verdict === 'timeout').map((r) => r.name);
    const summary = { kind, label, base, delta: kind === 'evidence' ? delta : null, packages, dir: dir.slice(root.length + 1), failed, results: results.map(({ tail, ...r }) => r) };
    writeFileSync(join(dir, 'summary.json'), `${JSON.stringify({ ...summary, results }, null, 2)}\n`);
    out(summary, failed.length ? 1 : 0);
  },

  fixes(args) {
    const o = flags(args);
    const slug = o._[0];
    const state = readState(slug);
    const file = join(runDir(slug), 'fixes.md');
    if (!existsSync(file)) fail(`no ${file}`);
    const rows = parseFixes(readFileSync(file, 'utf8'));
    const problems = fixesProblems(rows);
    if (problems.length) out({ ok: false, problems }, 1);
    const decision = fixDecision(rows, state.fixRounds, Number(o['max-rounds'] ?? state.limits.maxFixRounds));
    if (o['start-round'] && decision.action === 'fix') {
      state.fixRounds.push({ round: state.fixRounds.length + 1, open: decision.open, closed: [], head: sh('git', ['rev-parse', 'HEAD']).stdout });
      writeState(slug, state);
    }
    if (o['end-round']) {
      const last = state.fixRounds.at(-1);
      if (!last) fail('no round to end');
      last.closed = rows.filter((r) => r.status === 'closed' && last.open.includes(r.id)).map((r) => r.id);
      writeState(slug, state);
    }
    out({ ok: true, rows: rows.length, ...decision, rounds: state.fixRounds.length });
  },
};

function writeEvidence(dir, { base, delta, packages, results, slug, state }) {
  const git = (...a) => sh('git', a).stdout;
  writeFileSync(join(dir, 'diff.patch'), sh('git', ['diff', base], { maxBuffer: 256 * 1024 * 1024 }).stdout + '\n');
  if (delta) writeFileSync(join(dir, 'delta.patch'), sh('git', ['diff', delta], { maxBuffer: 256 * 1024 * 1024 }).stdout + '\n');
  const untracked = git('ls-files', '--others', '--exclude-standard');
  const lines = [
    `# Evidence pack: ${slug}`,
    '',
    `- base: \`${base}\` · HEAD: \`${git('rev-parse', 'HEAD')}\` · branch: \`${git('branch', '--show-current')}\``,
    `- spec: \`${state?.folder ?? '?'}/spec.md\` · plan: \`${state?.folder ?? '?'}/plan.md\``,
    `- packages checked: ${packages.join(', ') || 'none'}`,
    `- diff: \`${join(dir, 'diff.patch').slice(root.length + 1)}\` (untracked files are not in it, see below)`,
    ...(delta ? [
      `- delta base (start of the last fix round): \`${delta}\` · delta: \`${join(dir, 'delta.patch').slice(root.length + 1)}\``,
      '', '## git diff --stat <delta base>', '```', git('diff', '--stat', delta) || '(none)', '```',
    ] : []),
    '',
    '## git status --short --untracked-files=all',
    '```', git('status', '--short', '--untracked-files=all') || '(clean)', '```',
    '## git diff --stat',
    '```', git('diff', '--stat', base) || '(none)', '```',
    '## untracked files',
    '```', untracked || '(none)', '```',
    `## git log --oneline ${base}..HEAD`,
    '```', git('log', '--oneline', `${base}..HEAD`) || '(none)', '```',
    '## Commands',
    '| command | exit | verdict | log |',
    '|---|---|---|---|',
    ...results.map((r) => `| \`${r.cmd}\` (${r.name}) | ${r.exit ?? '-'} | ${r.verdict}${r.reason ? ` — ${r.reason}` : ''} | ${r.log ? `\`${r.log}\`` : '-'} |`),
    '',
    '## Output tails (last lines; full output in the log files)',
    ...results.filter((r) => r.tail).flatMap((r) => [`### ${r.name} (exit ${r.exit})`, '```', r.tail, '```']),
  ];
  writeFileSync(join(dir, 'evidence.md'), `${lines.join('\n')}\n`);
}

const [command, ...rest] = process.argv.slice(2);
try {
  if (!commands[command]) fail(`unknown command "${command ?? ''}"; see the header of this file`);
  commands[command](rest);
} catch (error) {
  fail(error.message);
}
