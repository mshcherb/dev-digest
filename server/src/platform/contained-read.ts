import { readFile, realpath, stat } from 'node:fs/promises';
import { isAbsolute, relative, resolve, sep } from 'node:path';

/** Upper bound for a single file read off a checkout (sources, configs, docs). */
export const MAX_CHECKOUT_FILE_BYTES = 2 * 1024 * 1024;

export type ContainedFailure = 'missing' | 'refused' | 'too_large' | 'unreadable';

export type ContainedResolution =
  | { ok: true; real: string; size: number; mtimeMs: number }
  | { ok: false; reason: ContainedFailure };

function errorCode(err: unknown): string | undefined {
  return typeof err === 'object' && err !== null && 'code' in err
    ? String((err as { code: unknown }).code)
    : undefined;
}

/**
 * Resolve a repository-relative file of a clone and say WHY it can't be used.
 * A cloned repo is untrusted input — it can commit a symlink such as
 * `src/config.ts -> ../../../.env` that a plain `readFile(join(clone, rel))`
 * follows straight out of the checkout and into prompts, traces and the index.
 * The path must resolve (after symlinks) inside the clone but outside any
 * `.git/` directory, be a regular file, and be at most `maxBytes`.
 *
 * Reasons: ENOENT → `missing`; escape, `.git`, absolute, NUL, not a regular
 * file → `refused`; over `maxBytes` → `too_large`; any other error → `unreadable`.
 */
export async function resolveContainedFile(
  cloneRoot: string,
  rel: string,
  opts: { maxBytes?: number } = {},
): Promise<ContainedResolution> {
  const maxBytes = opts.maxBytes ?? MAX_CHECKOUT_FILE_BYTES;
  if (!rel || isAbsolute(rel) || rel.includes('\0')) return { ok: false, reason: 'refused' };
  try {
    const realRoot = await realpath(cloneRoot);
    const real = await realpath(resolve(realRoot, rel));
    if (real === realRoot || !real.startsWith(realRoot.endsWith(sep) ? realRoot : realRoot + sep)) {
      return { ok: false, reason: 'refused' };
    }
    // Git metadata is not repository content (`.git/config` may hold credentials).
    // Any letter case: the filesystem may be case-insensitive.
    if (relative(realRoot, real).split(sep).some((part) => part.toLowerCase() === '.git')) {
      return { ok: false, reason: 'refused' };
    }
    const info = await stat(real);
    if (!info.isFile()) return { ok: false, reason: 'refused' };
    if (info.size > maxBytes) return { ok: false, reason: 'too_large' };
    return { ok: true, real, size: info.size, mtimeMs: info.mtimeMs };
  } catch (err) {
    return { ok: false, reason: errorCode(err) === 'ENOENT' ? 'missing' : 'unreadable' };
  }
}

export type ContainedText =
  | { ok: true; text: string; real: string }
  | { ok: false; reason: ContainedFailure };

/**
 * Read a contained file as strict UTF-8 text (invalid UTF-8 or a NUL byte →
 * `unreadable`). Same containment rules as `resolveContainedFile`.
 */
export async function readContainedText(
  cloneRoot: string,
  rel: string,
  opts: { maxBytes?: number } = {},
): Promise<ContainedText> {
  const resolved = await resolveContainedFile(cloneRoot, rel, opts);
  if (!resolved.ok) return resolved;
  try {
    const buf = await readFile(resolved.real);
    const text = new TextDecoder('utf-8', { fatal: true }).decode(buf);
    if (text.includes('\0')) return { ok: false, reason: 'unreadable' };
    return { ok: true, text, real: resolved.real };
  } catch (err) {
    return { ok: false, reason: errorCode(err) === 'ENOENT' ? 'missing' : 'unreadable' };
  }
}

/**
 * Read a repository-relative file from a clone, or `null` when it can't be
 * read safely (callers treat "no content" as "skip this file"). Returns `null`
 * for every refusal; see `resolveContainedFile` for the rules and the reasons.
 */
export async function readContainedFile(
  cloneRoot: string,
  rel: string,
  opts: { maxBytes?: number } = {},
): Promise<string | null> {
  const resolved = await resolveContainedFile(cloneRoot, rel, opts);
  if (!resolved.ok) return null;
  try {
    return await readFile(resolved.real, 'utf8');
  } catch {
    return null;
  }
}
