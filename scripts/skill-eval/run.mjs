#!/usr/bin/env node
// Runs every prepared run of an iteration with a headless `claude -p` session, so that the baseline
// cannot see the skill: no skills, no user settings and no MCP servers are loaded, and the working
// directory is the run's outputs/ folder. Keep the iteration outside the repository, otherwise its
// CLAUDE.md is loaded. The with-skill run may read only SKILL.md outside its folder.
// Writes <run>/transcript.jsonl and <run>/timing.json. Uses the Claude Code subscription.
// Usage: node scripts/skill-eval/run.mjs --skill <skill dir> --iteration <dir> [--model sonnet] [--parallel 3]
import { readFileSync, writeFileSync, existsSync, readdirSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { spawn } from 'node:child_process';
import { parseArgs, listRunDirs } from './lib.mjs';

const args = parseArgs(process.argv.slice(2), { skill: 'value', iteration: 'value', model: 'value', parallel: 'value' });
if (!args.skill || !args.iteration) {
  console.error('usage: run.mjs --skill <dir> --iteration <dir> [--model sonnet] [--parallel 3]');
  process.exit(2);
}
const iteration = resolve(args.iteration);
const skillFile = join(resolve(args.skill), 'SKILL.md');
const queue = readdirSync(iteration)
  .map((n) => join(iteration, n))
  .filter((d) => statSync(d).isDirectory())
  .flatMap((d) => listRunDirs(d))
  .filter((r) => existsSync(join(r.dir, 'executor-prompt.md')) && !existsSync(join(r.dir, 'timing.json')));

function runOne({ config, dir }) {
  const allowed = ['Write', 'Edit', 'Bash(npx vitest:*)', 'Bash(./node_modules/.bin/vitest:*)'];
  if (config === 'with_skill') allowed.push(`Read(/${skillFile})`);
  const env = { ...process.env };
  delete env.CLAUDECODE;
  const argv = ['-p', '--model', args.model ?? 'sonnet', '--output-format', 'stream-json', '--verbose',
    '--no-session-persistence', '--disable-slash-commands', '--setting-sources', 'project', '--strict-mcp-config',
    '--permission-mode', 'acceptEdits', '--allowedTools', allowed.join(',')];
  return new Promise((done) => {
    const p = spawn('claude', argv, { cwd: join(dir, 'outputs'), env, timeout: 600_000 });
    let out = '';
    let err = '';
    p.stdout.on('data', (d) => (out += d));
    p.stderr.on('data', (d) => (err += d));
    p.on('error', (e) => (err += e.message));
    p.on('close', (code) => {
      writeFileSync(join(dir, 'transcript.jsonl'), out);
      const events = out.split('\n').filter(Boolean).flatMap((l) => { try { return [JSON.parse(l)]; } catch { return []; } });
      const result = events.find((e) => e.type === 'result');
      const ok = code === 0 && result && !result.is_error;
      if (ok) {
        const u = result.usage ?? {};
        const tokens = (u.input_tokens ?? 0) + (u.output_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0);
        writeFileSync(join(dir, 'timing.json'), JSON.stringify({ total_tokens: tokens, duration_ms: result.duration_ms, total_duration_seconds: +(result.duration_ms / 1000).toFixed(1) }) + '\n');
      }
      console.log(`${ok ? 'ok  ' : 'FAIL'} ${dir.slice(iteration.length + 1)}${ok ? '' : ` exit ${code} ${err.slice(0, 300)} ${result?.result?.slice(0, 300) ?? ''}`}`);
      done(ok);
    });
    p.stdin.end(readFileSync(join(dir, 'executor-prompt.md'), 'utf8'));
  });
}

let failed = 0;
const workers = Array.from({ length: Number(args.parallel ?? 3) }, async () => {
  for (let r = queue.shift(); r; r = queue.shift()) if (!(await runOne(r))) failed++;
});
await Promise.all(workers);
process.exit(failed ? 1 : 0);
