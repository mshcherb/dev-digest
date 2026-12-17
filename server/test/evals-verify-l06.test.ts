/**
 * Guard of `pnpm verify:l06` (AC-75, AC-77). The script must stay hermetic: none of its test files
 * may reach the app, the composition root, the database client or the Postgres helper, directly or
 * through a helper. It reads import specifiers, not file text, so a string that only names
 * `buildApp` is fine.
 */
import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, posix } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const SELF = 'test/evals-verify-l06.test.ts';
const SCRIPT =
  'vitest run test/evals-scoring.test.ts test/evals-run-snapshot.test.ts test/evals-run-failures.test.ts test/evals-model-transport.test.ts test/shared-evals-copies.test.ts test/evals-verify-l06.test.ts';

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
    expect(files).toHaveLength(6);
    expect(files).toContain(SELF);
    for (const f of files) expect(existsSync(join(ROOT, f)), f).toBe(true);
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
