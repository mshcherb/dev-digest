// Covers the runner bundle reader: every file of the build output is listed, a missing build is a 409 code (AC-05, AC-90).
import { mkdtemp, mkdir, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { FsRunnerBundle } from '../src/modules/ci/infrastructure/fs-runner-bundle.js';
import { statusForErrorCode } from '../src/http/error-status.js';

let dir: string;

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'ci-runner-'));
});

afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

describe('FsRunnerBundle', () => {
  it('AC-05: lists index.js and every other build file under .devdigest/runner/ with sizes, sorted', async () => {
    await writeFile(join(dir, 'index.js'), 'console.log("é")');
    await writeFile(join(dir, '300.index.js'), 'chunk');
    await writeFile(join(dir, 'package.json'), '{}');
    await mkdir(join(dir, 'sub'));
    await writeFile(join(dir, 'sub', 'x.js'), 'x');
    const files = await new FsRunnerBundle(dir).list();
    // the entry, the dynamic-import chunk, package.json and nested files all ship; sizes are UTF-8 bytes
    expect(files.map((f) => [f.path, f.sizeBytes])).toEqual([
      ['.devdigest/runner/300.index.js', 5],
      ['.devdigest/runner/index.js', 17],
      ['.devdigest/runner/package.json', 2],
      ['.devdigest/runner/sub/x.js', 1],
    ]);
  });

  it('AC-05: file contents are returned as text', async () => {
    await writeFile(join(dir, 'index.js'), 'run();');
    const [file] = await new FsRunnerBundle(dir).list();
    // the contents are what a commit or a zip entry will carry
    expect(file!.contents).toBe('run();');
  });

  it('AC-05: a symlink in the build directory is not followed', async () => {
    await writeFile(join(dir, 'index.js'), 'a');
    await symlink('/etc/hostname', join(dir, 'leak.txt'));
    const files = await new FsRunnerBundle(dir).list();
    // only the regular file is listed
    expect(files.map((f) => f.path)).toEqual(['.devdigest/runner/index.js']);
  });

  it('AC-90: a missing directory fails with ci_runner_bundle_missing and the build hint', async () => {
    const promise = new FsRunnerBundle(join(dir, 'nope')).list();
    // the exact code and message of the spec
    await expect(promise).rejects.toMatchObject({
      code: 'ci_runner_bundle_missing',
      message: 'Runner bundle not built: run `pnpm build` in agent-runner',
    });
  });

  it('AC-90: a directory without index.js fails the same way', async () => {
    await writeFile(join(dir, 'other.js'), 'x');
    const promise = new FsRunnerBundle(dir).list();
    // an incomplete build counts as missing
    await expect(promise).rejects.toMatchObject({ code: 'ci_runner_bundle_missing' });
  });

  it('AC-90: the code answers 409', () => {
    // status mapping of the code
    expect(statusForErrorCode('ci_runner_bundle_missing')).toBe(409);
  });
});
