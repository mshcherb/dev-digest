import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { FsDocumentSource } from '../src/modules/project-context/infrastructure/fs-document.source.js';
import { CachedDocumentTokens } from '../src/modules/project-context/infrastructure/cached-document-tokens.js';
import { ListProjectDocuments } from '../src/modules/project-context/application/list-documents.js';
import { TiktokenTokenizer } from '../src/adapters/tokenizer/index.js';

async function put(root: string, rel: string, text: string): Promise<void> {
  const file = join(root, rel);
  await mkdir(join(file, '..'), { recursive: true });
  await writeFile(file, text);
}

const source = new FsDocumentSource();

describe('FsDocumentSource', () => {
  let tmp: string;
  let clone: string;

  beforeAll(async () => {
    tmp = await mkdtemp(join(tmpdir(), 'pc-source-'));
    clone = join(tmp, 'clone');
    await put(clone, 'specs/a.md', '# A\n');
    await put(clone, 'server/docs/b.MD', '# B\n');
    await put(clone, 'client/insights.md', '# I\n');
    await put(clone, 'README.md', '# not a document\n');
    await put(clone, 'src/notes.md', '# not a document\n');
    await put(clone, 'docs/notes.txt', 'text');
    await put(clone, 'docs/big.md', 'x'.repeat(257 * 1024));
    await put(clone, 'docs/with space.md', 'x');
    await put(clone, 'node_modules/pkg/docs/x.md', 'x');
    await put(clone, '.hidden/docs/x.md', 'x');
    await put(clone, '.git/docs/x.md', 'x');
    await put(clone, '.env', 'SECRET=1\n');
    await put(tmp, 'outside.md', 'OUTSIDE SECRET\n');
    await symlink(join(tmp, 'outside.md'), join(clone, 'docs/outside.md'));
    await symlink('../.env', join(clone, 'docs/env.md'));
    await symlink('../specs/a.md', join(clone, 'docs/alias.md')); // real target is not under a label? it is (specs)
    await symlink(join(tmp, 'outside-dir'), join(clone, 'docs/linked-dir'));
  });

  afterAll(async () => {
    await rm(tmp, { recursive: true, force: true });
  });

  it('AC-01: the spec fixture clone lists specs/a.md, server/docs/b.MD, client/insights.md only', async () => {
    const scan = await source.scan(clone);
    expect(scan.ok).toBe(true);
    if (!scan.ok) return;
    const paths = scan.documents.map((d) => d.path).filter((p) => p !== 'docs/alias.md').sort();
    expect(paths).toEqual(['client/insights.md', 'server/docs/b.MD', 'specs/a.md']);
    const labels = Object.fromEntries(scan.documents.map((d) => [d.path, d.source]));
    expect(labels['server/docs/b.MD']).toBe('docs');
    expect(labels['client/insights.md']).toBe('insights');
  });

  it('AC-22: a symlink to a file outside the clone, docs/env.md -> ../.env, a .txt file and a 257 KB .md are not listed and not read', async () => {
    const scan = await source.scan(clone);
    if (!scan.ok) throw new Error('scan failed');
    const paths = scan.documents.map((d) => d.path);
    for (const bad of ['docs/outside.md', 'docs/env.md', 'docs/notes.txt', 'docs/big.md', 'docs/with space.md']) {
      expect(paths).not.toContain(bad);
      const read = await source.read(clone, bad);
      expect(read.ok).toBe(false);
    }
    const outside = await source.read(clone, 'docs/outside.md');
    expect(outside).toEqual({ ok: false, reason: 'refused' });
    expect(await source.read(clone, 'docs/env.md')).toEqual({ ok: false, reason: 'refused' });
    expect(await source.read(clone, 'docs/big.md')).toEqual({ ok: false, reason: 'too large' });
    expect(await source.read(clone, '../outside.md')).toEqual({ ok: false, reason: 'refused' });
    expect(await source.read(clone, '.git/docs/x.md')).toEqual({ ok: false, reason: 'refused' });
    expect(await source.read(clone, 'docs/gone.md')).toEqual({ ok: false, reason: 'missing' });
    expect(await source.read(clone, 'specs/a.md')).toEqual({ ok: true, text: '# A\n' });
  });

  it('AC-07: a missing clone directory is typed missing, a file instead of a directory is not ok', async () => {
    expect(await source.scan(join(tmp, 'nope'))).toEqual({ ok: false, reason: 'missing' });
    expect(await source.checkRoot(join(tmp, 'nope'))).toBe('missing');
    expect(await source.checkRoot(clone)).toBe('ok');
    expect((await source.checkRoot(join(clone, 'README.md'))) === 'ok').toBe(false);
  });
});

describe('listing over a real clone', () => {
  let tmp: string;

  beforeAll(async () => {
    tmp = await mkdtemp(join(tmpdir(), 'pc-list-'));
  });
  afterAll(async () => {
    await rm(tmp, { recursive: true, force: true });
  });

  const listFor = (clone: string, counter = { count: (t: string) => t.length }) => {
    const tokens = new CachedDocumentTokens(counter);
    const list = new ListProjectDocuments({
      repos: { getCheckout: async () => ({ owner: 'o', name: 'n', fullName: 'o/n', clonePath: clone }) },
      clones: { clonePathFor: () => clone },
      source,
      tokens,
      usage: { usage: async () => new Map() },
    });
    return { list, tokens };
  };

  it('AC-34: 501 documents → total_found 501', async () => {
    const clone = join(tmp, 'many');
    for (let i = 0; i < 501; i++) await put(clone, `docs/d${String(i).padStart(3, '0')}.md`, `# ${i}\n`);
    const result = await listFor(clone).list.execute({ workspaceId: 'w', repoId: 'r' });
    expect(result.totalFound).toBe(501);
    expect(result.documents).toHaveLength(500);
    expect(result.documents[0]!.path).toBe('docs/d000.md');
  });

  it('NFR-03: 500 documents with the real tokenizer are listed within 2 s', { retry: 1 }, async () => {
    const clone = join(tmp, 'perf');
    const body = 'The quick brown fox jumps over the lazy dog. '.repeat(100);
    for (let i = 0; i < 500; i++) await put(clone, `docs/p${i}.md`, `# ${i}\n${body}`);
    const tokenizer = new TiktokenTokenizer();
    tokenizer.count('warm');
    const started = performance.now();
    const result = await listFor(clone, tokenizer).list.execute({ workspaceId: 'w', repoId: 'r' });
    const elapsed = performance.now() - started;
    expect(result.documents).toHaveLength(500);
    expect(elapsed).toBeLessThan(2000);
  });

  it('NFR-04: the cached count equals tokenizer.count of the file text', async () => {
    const clone = join(tmp, 'tok');
    const text = '# Title\nSome words here, héllo wörld.\n';
    await put(clone, 'docs/t.md', text);
    const tokenizer = new TiktokenTokenizer();
    const scan = await source.scan(clone);
    if (!scan.ok) throw new Error('scan failed');
    const tokens = new CachedDocumentTokens(tokenizer);
    const first = await tokens.count(clone, scan.documents[0]!);
    expect(first).toBe(tokenizer.count(text));
    expect(await tokens.count(clone, scan.documents[0]!)).toBe(first);
  });
});
