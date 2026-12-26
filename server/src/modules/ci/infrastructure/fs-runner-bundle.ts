// New for this repo: reads the locally built agent-runner (`agent-runner/dist`) so the export can ship it (AC-05, AC-90).
import { lstat, readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { AppError } from '../../../kernel/errors.js';
import { RUNNER_DIR } from '../domain/constants.js';
import type { RunnerBundle, RunnerFile } from '../application/ports.js';

export const RUNNER_BUNDLE_MISSING_MESSAGE = 'Runner bundle not built: run `pnpm build` in agent-runner';

const missing = () => new AppError('ci_runner_bundle_missing', RUNNER_BUNDLE_MISSING_MESSAGE);

/**
 * Lists every regular file under the build directory (the bundle may hold chunks and a package.json next to
 * `index.js`). Symlinks are skipped, never followed. Paths are POSIX, under `.devdigest/runner/`, sorted.
 */
export class FsRunnerBundle implements RunnerBundle {
  constructor(private readonly dir: string) {}

  async list(): Promise<RunnerFile[]> {
    const relPaths: string[] = [];
    try {
      await this.walk('', relPaths);
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === 'ENOENT' || (err as NodeJS.ErrnoException).code === 'ENOTDIR') {
        throw missing();
      }
      throw err;
    }
    if (!relPaths.includes('index.js')) throw missing();
    relPaths.sort();
    const files: RunnerFile[] = [];
    for (const rel of relPaths) {
      const abs = join(this.dir, ...rel.split('/'));
      const contents = await readFile(abs, 'utf8');
      files.push({ path: `${RUNNER_DIR}/${rel}`, sizeBytes: Buffer.byteLength(contents, 'utf8'), contents });
    }
    return files;
  }

  private async walk(rel: string, out: string[]): Promise<void> {
    const abs = rel === '' ? this.dir : join(this.dir, ...rel.split('/'));
    const entries = await readdir(abs, { withFileTypes: true });
    for (const entry of entries) {
      const childRel = rel === '' ? entry.name : `${rel}/${entry.name}`;
      const info = await lstat(join(this.dir, ...childRel.split('/')));
      if (info.isSymbolicLink()) continue;
      if (info.isDirectory()) await this.walk(childRel, out);
      else if (info.isFile()) out.push(childRel);
    }
  }
}
