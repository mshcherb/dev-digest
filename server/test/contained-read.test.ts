import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { mkdtemp, mkdir, writeFile, symlink, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { readContainedFile, resolveContainedFile, readContainedText } from '../src/platform/contained-read.js';
import { parseChangedFiles } from '../src/adapters/astgrep/index.js';

/**
 * S6 — a cloned repo is untrusted: a committed symlink must never let a read
 * escape the clone (into ~/.devdigest/secrets.json, .env, …).
 */
describe('readContainedFile', () => {
  let base: string;
  let clone: string;

  beforeAll(async () => {
    base = await mkdtemp(join(tmpdir(), 'dd-contained-'));
    clone = join(base, 'clone');
    await mkdir(join(clone, 'src'), { recursive: true });
    // Parseable TS, so a leaked read would surface as an extra symbol.
    await writeFile(join(base, 'secret.env'), 'export function leakedSecret() { return 1; }\n');
    await writeFile(join(clone, 'src', 'ok.ts'), 'export const ok = 1;\n');
    await symlink(join(base, 'secret.env'), join(clone, 'src', 'evil.ts'));
    await symlink('ok.ts', join(clone, 'src', 'alias.ts'));
    await writeFile(join(clone, 'big.txt'), 'x'.repeat(64));
  });

  afterAll(async () => {
    await rm(base, { recursive: true, force: true });
  });

  it('reads a regular file inside the clone', async () => {
    expect(await readContainedFile(clone, 'src/ok.ts')).toBe('export const ok = 1;\n');
  });

  it('follows a symlink that stays inside the clone', async () => {
    expect(await readContainedFile(clone, 'src/alias.ts')).toBe('export const ok = 1;\n');
  });

  it('refuses a symlink pointing outside the clone', async () => {
    expect(await readContainedFile(clone, 'src/evil.ts')).toBeNull();
  });

  it('refuses ../ traversal, absolute paths, directories and oversize files', async () => {
    expect(await readContainedFile(clone, '../secret.env')).toBeNull();
    expect(await readContainedFile(clone, join(base, 'secret.env'))).toBeNull();
    expect(await readContainedFile(clone, 'src')).toBeNull();
    expect(await readContainedFile(clone, 'big.txt', { maxBytes: 10 })).toBeNull();
    expect(await readContainedFile(clone, 'missing.ts')).toBeNull();
  });

  it('refuses git metadata, directly or through a symlink', async () => {
    await mkdir(join(clone, '.git'));
    await writeFile(join(clone, '.git', 'config'), '[core]\n');
    await symlink(join('..', '.git', 'config'), join(clone, 'src', 'gitconfig'));
    await writeFile(join(clone, '.gitignore'), 'dist\n');
    expect(await readContainedFile(clone, '.git/config')).toBeNull();
    expect(await readContainedFile(clone, 'src/gitconfig')).toBeNull();
    expect(await readContainedFile(clone, '.gitignore')).toBe('dist\n');
  });

  it('the diff-scoped ast-grep parse skips an escaping symlink', async () => {
    const both = await parseChangedFiles(clone, ['src/ok.ts', 'src/evil.ts']);
    const okOnly = await parseChangedFiles(clone, ['src/ok.ts']);
    expect(both.symbols).toEqual(okOnly.symbols);
    expect(JSON.stringify(both)).not.toContain('leakedSecret');
  });
});

describe('resolveContainedFile / readContainedText reasons', () => {
  let base: string;
  let clone: string;

  beforeAll(async () => {
    base = await mkdtemp(join(tmpdir(), 'dd-contained-reason-'));
    clone = join(base, 'clone');
    await mkdir(join(clone, 'docs'), { recursive: true });
    await mkdir(join(clone, '.git'));
    await writeFile(join(clone, '.git', 'config'), '[core]\n');
    await writeFile(join(base, 'secret.md'), 'secret\n');
    await writeFile(join(clone, 'docs', 'ok.md'), '# ok\n');
    await symlink(join(base, 'secret.md'), join(clone, 'docs', 'evil.md'));
    await writeFile(join(clone, 'docs', 'big.md'), 'x'.repeat(257 * 1024));
    await writeFile(join(clone, 'docs', 'bad.md'), Buffer.from([0xff, 0xfe, 0x41]));
    await writeFile(join(clone, 'docs', 'nul.md'), 'a\0b');
  });

  afterAll(async () => {
    await rm(base, { recursive: true, force: true });
  });

  it('AC-22: a symlink outside the clone, .git and a directory are refused', async () => {
    expect(await resolveContainedFile(clone, 'docs/evil.md')).toEqual({ ok: false, reason: 'refused' });
    expect(await resolveContainedFile(clone, '.git/config')).toEqual({ ok: false, reason: 'refused' });
    expect(await resolveContainedFile(clone, 'docs')).toEqual({ ok: false, reason: 'refused' });
    expect(await resolveContainedFile(clone, '../secret.md')).toEqual({ ok: false, reason: 'refused' });
    expect(await resolveContainedFile(clone, join(base, 'secret.md'))).toEqual({ ok: false, reason: 'refused' });
    expect(await readContainedText(clone, 'docs/evil.md')).toEqual({ ok: false, reason: 'refused' });
  });

  it('AC-20: missing, 257 KB, invalid UTF-8 and NUL are told apart', async () => {
    expect(await resolveContainedFile(clone, 'docs/none.md')).toEqual({ ok: false, reason: 'missing' });
    expect(await resolveContainedFile(clone, 'docs/big.md', { maxBytes: 256 * 1024 })).toEqual({
      ok: false,
      reason: 'too_large',
    });
    expect(await readContainedText(clone, 'docs/bad.md')).toEqual({ ok: false, reason: 'unreadable' });
    expect(await readContainedText(clone, 'docs/nul.md')).toEqual({ ok: false, reason: 'unreadable' });
    const ok = await readContainedText(clone, 'docs/ok.md');
    expect(ok.ok && ok.text).toBe('# ok\n');
    const info = await resolveContainedFile(clone, 'docs/ok.md');
    expect(info.ok && info.size).toBe(5);
  });
});
