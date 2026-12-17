/**
 * Guard of `pnpm verify:l06` (AC-75, AC-77). The script must stay hermetic: none of its test files
 * may reach the app, the composition root, the database client or the Postgres helper, directly or
 * through a helper. It reads import specifiers, not file text, so a string that only names
 * `buildApp` is fine.
 */
import { afterEach, beforeEach, describe, it, expect } from 'vitest';
import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, posix } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const SELF = 'test/evals-verify-l06.test.ts';
/** The mandatory part: no Docker, database, network or key. It stays listed, first, in this order. */
const MANDATORY =
  'vitest run test/evals-scoring.test.ts test/evals-run-snapshot.test.ts test/evals-run-failures.test.ts test/evals-model-transport.test.ts test/shared-evals-copies.test.ts test/evals-verify-l06.test.ts';
/** Integration files (AC-89): they skip themselves without Docker. */
const INTEGRATION = ['test/evals-migration.it.test.ts', 'test/evals-routes.it.test.ts'];
const EXTRA = 'node scripts/verify-l06-extra.mjs';
const SCRIPT = `${MANDATORY} ${INTEGRATION.join(' ')} && ${EXTRA}`;

/** Static (`import`, `import type`, `export ... from`), side-effect and dynamic import specifiers. */
export function importSpecifiers(source: string): string[] {
  const out: string[] = [];
  const patterns = [
    /\b(?:import|export)\s+(?:type\s+)?[^'"`;()]*?\sfrom\s*['"]([^'"\n]+)['"]/g,
    /\bimport\s+['"]([^'"\n]+)['"]/g,
    /\bimport\s*\(\s*['"]([^'"\n]+)['"]\s*\)/g,
    /\brequire\s*\(\s*['"]([^'"\n]+)['"]\s*\)/g,
  ];
  for (const re of patterns) for (const m of source.matchAll(re)) out.push(m[1]!);
  return out;
}

const FORBIDDEN: { name: string; test: RegExp }[] = [
  { name: 'helpers/pg', test: /(^|\/)helpers\/pg$/ },
  { name: 'src/app', test: /(^|\/)src\/app$/ },
  { name: 'src/composition', test: /(^|\/)src\/composition$/ },
  { name: 'src/db', test: /(^|\/)src\/db(\/|$)/ },
];

const stripExt = (p: string) => p.replace(/\.(js|ts)$/, '');

/**
 * Forbidden imports reachable from `entry` (a path relative to `server/`). Relative specifiers are
 * followed when they point into `test/helpers/`. `read` gives a file's source or null.
 */
export function forbiddenImports(entry: string, read: (path: string) => string | null): string[] {
  const found: string[] = [];
  const seen = new Set<string>();
  const visit = (file: string): void => {
    if (seen.has(file)) return;
    seen.add(file);
    const source = read(file);
    if (source === null) return;
    for (const spec of importSpecifiers(source)) {
      const resolved = spec.startsWith('.') ? stripExt(posix.normalize(posix.join(posix.dirname(file), spec))) : stripExt(spec);
      for (const f of FORBIDDEN) if (f.test.test(resolved)) found.push(`${file} -> ${f.name}`);
      if (spec.startsWith('.') && resolved.startsWith('test/helpers/')) visit(`${resolved}.ts`);
    }
  };
  visit(entry);
  return found;
}

const diskRead = (path: string): string | null => {
  const full = join(ROOT, path);
  return existsSync(full) ? readFileSync(full, 'utf8') : null;
};

describe('verify:l06 stays hermetic', () => {
  const scripts = (JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')) as { scripts: Record<string, string> }).scripts;
  const files = (scripts['verify:l06'] ?? '').split(/\s+/).filter((t) => t.startsWith('test/'));

  it('AC-75: the script is the agreed text and every file it names exists', () => {
    expect(scripts['verify:l06']).toBe(SCRIPT);
    expect(files).toHaveLength(8);
    expect(files).toContain(SELF);
    for (const f of files) expect(existsSync(join(ROOT, f)), f).toBe(true);
  });

  it('AC-77: the mandatory part stays listed, first, and the vitest part runs before the extra script', () => {
    const script = scripts['verify:l06'] ?? '';
    expect(script.startsWith(`${MANDATORY} `)).toBe(true);
    const [vitestPart, ...rest] = script.split(' && ');
    expect(rest).toEqual([EXTRA]);
    // The vitest part has no flag that could hide a failure.
    expect(vitestPart).not.toMatch(/--passWithNoTests|--bail|\|\|/);
  });

  it('AC-89: both integration files are listed and skip themselves without Docker', () => {
    for (const f of INTEGRATION) {
      expect(files, f).toContain(f);
      const source = diskRead(f) ?? '';
      // The gate is `dockerAvailable()`, and it must be able to turn the suite off.
      expect(source, f).toMatch(/dockerAvailable\(\)/);
      expect(source, f).toMatch(/describe\.skip(If\(!hasDocker\))?/);
      // Nothing may open a database or a container while the module is imported.
      const topLevel = source.split('\n').filter((l) => /^(const|let|await)\s/.test(l) && /startPg\(|PostgreSqlContainer\(|postgres\(/.test(l));
      expect(topLevel, f).toEqual([]);
    }
  });

  it('AC-77: no named unit test reaches the app, the composition root, the database or Postgres, directly or through a helper', () => {
    // An empty list would pass for nothing.
    expect(files.length).toBeGreaterThan(0);
    const offenders = files
      .filter((f) => f !== SELF && !f.includes('.it.test.'))
      .flatMap((f) => forbiddenImports(f, diskRead));
    expect(offenders).toEqual([]);
  });

  it('AC-77: the guard refuses an inline sample with a forbidden import', () => {
    const fs: Record<string, string> = {
      'test/sample.test.ts': "import { buildApp } from '../src/app.js';\nbuildApp();",
    };
    expect(forbiddenImports('test/sample.test.ts', (p) => fs[p] ?? null)).toEqual(['test/sample.test.ts -> src/app']);
    const others = ["import type { X } from '../src/composition.js';", "const m = await import('../src/db/client.js');", "import { pg } from './helpers/pg.js';"];
    for (const src of others) {
      expect(forbiddenImports('test/s.test.ts', (p) => (p === 'test/s.test.ts' ? src : null)), src).toHaveLength(1);
    }
  });

  it('AC-77: the guard refuses a sample that reaches a forbidden module through a helper', () => {
    const fs: Record<string, string> = {
      'test/sample.test.ts': "import { make } from './helpers/make.js';\nmake();",
      'test/helpers/make.ts': "import { inner } from './inner.js';\nexport const make = inner;",
      'test/helpers/inner.ts': "export { buildApp } from '../../src/app.js';\nexport const inner = 1;",
    };
    expect(forbiddenImports('test/sample.test.ts', (p) => fs[p] ?? null)).toEqual(['test/helpers/inner.ts -> src/app']);
  });

  it('AC-77: the guard accepts a sample that only names buildApp, the database or a path in a string', () => {
    const src = [
      "import { describe } from 'vitest';",
      "const note = 'buildApp lives in src/app.ts, the db client in src/db/client.ts, helpers/pg is for it tests';",
      '// buildApp from src/app.js',
      'describe(note, () => undefined);',
    ].join('\n');
    expect(forbiddenImports('test/sample.test.ts', (p) => (p === 'test/sample.test.ts' ? src : null))).toEqual([]);
  });
});

/**
 * AC-95: the extra script, run for real with a `pnpm` stand-in first on PATH. The stand-in answers
 * `typecheck` and `eval:quality` as set by the test, so no check here compiles, installs or calls a model.
 */
describe('verify:l06 extended checks (scripts/verify-l06-extra.mjs)', () => {
  const SCRIPT_PATH = join(ROOT, 'scripts/verify-l06-extra.mjs');
  const QUALITY_SUMMARY = 'Total: 7 skills, 0 failures';
  let dir: string;

  const run = (env: Record<string, string>, pnpm: { typecheck?: number; quality?: number } = {}) => {
    const bin = join(dir, 'bin');
    mkdirSync(bin, { recursive: true });
    const stub = [
      '#!/bin/sh',
      `echo "pnpm $*" >> "${dir}/calls.log"`,
      'case "$1" in',
      `  typecheck) echo "typecheck output"; exit ${pnpm.typecheck ?? 0} ;;`,
      `  eval:quality) echo "${QUALITY_SUMMARY}"; exit ${pnpm.quality ?? 0} ;;`,
      'esac',
      'exit 2',
    ].join('\n');
    writeFileSync(join(bin, 'pnpm'), stub);
    chmodSync(join(bin, 'pnpm'), 0o755);
    const evals = join(dir, 'evals');
    mkdirSync(join(evals, 'node_modules'), { recursive: true });
    const spec = join(dir, 'spec.md');
    writeFileSync(spec, '# spec\n');
    const r = spawnSync(process.execPath, [SCRIPT_PATH], {
      cwd: ROOT,
      encoding: 'utf8',
      env: { PATH: `${bin}:${dirname(process.execPath)}`, SPEC_PATH: spec, EVALS_DIR: evals, ...env },
    });
    return { code: r.status, out: `${r.stdout}${r.stderr}` };
  };
  const calls = () => (existsSync(join(dir, 'calls.log')) ? readFileSync(join(dir, 'calls.log'), 'utf8').trim().split('\n') : []);

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'verify-l06-extra-'));
  });
  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  it('AC-95: all three checks pass, each with its own ok line, and the summary of eval:quality is shown', () => {
    const r = run({});
    // Exit 0 means that every check ran.
    expect(r.code).toBe(0);
    expect(r.out).toMatch(/^ok typecheck:/m);
    expect(r.out).toMatch(/^ok spec-file:/m);
    expect(r.out).toContain(`ok eval-quality: ${QUALITY_SUMMARY}`);
    expect(calls()).toEqual(['pnpm typecheck', 'pnpm eval:quality']);
  });

  it('AC-95: a missing spec file fails the command and names the file', () => {
    const r = run({ SPEC_PATH: '/nonexistent/spec.md' });
    expect(r.code).toBe(1);
    expect(r.out).toContain('FAIL spec-file: not found: /nonexistent/spec.md');
    // The check after the failure did not run.
    expect(calls()).toEqual(['pnpm typecheck']);
  });

  it('AC-95: a missing evals directory or evals/node_modules fails with the hint, never a silent skip', () => {
    for (const evals of ['/nonexistent/evals', join(dir, 'empty-evals')]) {
      mkdirSync(join(dir, 'empty-evals'), { recursive: true });
      const r = run({ EVALS_DIR: evals });
      expect(r.code, evals).toBe(1);
      expect(r.out, evals).toContain('run pnpm install in evals/');
    }
    expect(calls().filter((c) => c === 'pnpm eval:quality')).toEqual([]);
  });

  it('AC-95: a failing typecheck ends the command with exit 1 and a readable line, before the other checks', () => {
    const r = run({}, { typecheck: 1 });
    expect(r.code).toBe(1);
    expect(r.out).toContain('FAIL typecheck: pnpm typecheck exited with 1');
    expect(r.out).toContain('typecheck output');
    expect(r.out).not.toMatch(/^ok /m);
    expect(calls()).toEqual(['pnpm typecheck']);
  });

  it('AC-95: a failing eval:quality fails the command', () => {
    const r = run({}, { quality: 1 });
    expect(r.code).toBe(1);
    expect(r.out).toContain('FAIL eval-quality: pnpm eval:quality exited with 1');
  });

  it('AC-95: the script never reads a key or calls the network itself', () => {
    const source = readFileSync(SCRIPT_PATH, 'utf8');
    expect(source).not.toMatch(/fetch\(|https?:\/\/\w|API_KEY|node:https?|node:net/);
  });
});
