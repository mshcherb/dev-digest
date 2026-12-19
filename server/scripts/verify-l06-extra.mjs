#!/usr/bin/env node
/**
 * Extended checks of `pnpm verify:l06` (AC-95). Runs after the vitest part, so its result is
 * visible either way. Each check prints one line, `ok <name>: ...` or `FAIL <name>: ...`; the
 * first failure ends the script with exit code 1. Exit 0 means every check ran: nothing is
 * skipped silently (a missing `evals/node_modules` is a failure with a hint).
 *
 * Environment, for the negative checks only:
 *   SPEC_PATH  replaces `../specs/2026-12-17-eval-pipeline/spec.md`
 *   EVALS_DIR  replaces `../evals`
 * No check calls a model or the network: `eval:quality` reads SKILL.md files only.
 */
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const SERVER = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SPEC_PATH = process.env.SPEC_PATH ?? resolve(SERVER, '../specs/2026-12-17-eval-pipeline/spec.md');
const EVALS_DIR = process.env.EVALS_DIR ?? resolve(SERVER, '../evals');
// eslint-disable-next-line no-control-regex
const stripAnsi = (s) => s.replace(/\x1b\[[0-9;]*m/g, '');

function fail(name, message, output) {
  console.log(`FAIL ${name}: ${message}`);
  if (output) {
    const lines = stripAnsi(output).trimEnd().split('\n');
    console.log(lines.slice(-30).map((l) => `  | ${l}`).join('\n'));
  }
  process.exit(1);
}

/** Runs `pnpm <args>` in `cwd`; returns the combined output, or fails the check. */
function pnpm(name, cwd, args) {
  const r = spawnSync('pnpm', args, { cwd, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  const out = `${r.stdout ?? ''}${r.stderr ?? ''}`;
  if (r.error) fail(name, `cannot run pnpm ${args.join(' ')}: ${r.error.message}`);
  if (r.status !== 0) fail(name, `pnpm ${args.join(' ')} exited with ${r.status ?? r.signal}`, out);
  return stripAnsi(out);
}

// 1. server typecheck
pnpm('typecheck', SERVER, ['typecheck']);
console.log('ok typecheck: pnpm typecheck, 0 errors');

// 2. the spec exists
if (!existsSync(SPEC_PATH)) fail('spec-file', `not found: ${SPEC_PATH}`);
console.log(`ok spec-file: ${SPEC_PATH} exists`);

// 3. eval:quality, file checks only
if (!existsSync(EVALS_DIR)) fail('eval-quality', `directory not found: ${EVALS_DIR}; run pnpm install in evals/`);
if (!existsSync(resolve(EVALS_DIR, 'node_modules'))) {
  fail('eval-quality', `${resolve(EVALS_DIR, 'node_modules')} is missing; run pnpm install in evals/`);
}
const quality = pnpm('eval-quality', EVALS_DIR, ['eval:quality']);
const summary = quality.split('\n').find((l) => l.startsWith('Total:'));
if (!summary) fail('eval-quality', 'no "Total:" summary line in the output', quality);
console.log(`ok eval-quality: ${summary}`);
