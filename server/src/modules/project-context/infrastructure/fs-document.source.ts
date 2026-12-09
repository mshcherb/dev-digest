import { readdir, realpath, stat } from 'node:fs/promises';
import { join, relative, sep } from 'node:path';
import {
  readContainedText,
  resolveContainedFile,
} from '../../../platform/contained-read.js';
import { MAX_DOCUMENT_BYTES } from '../domain/constants.js';
import { classifyDocumentPath } from '../domain/document-path.js';
import type {
  DocumentSource,
  ReadFailure,
  ReadResult,
  ScanResult,
  ScannedDocument,
} from '../application/ports.js';

function code(err: unknown): string | undefined {
  return typeof err === 'object' && err !== null && 'code' in err
    ? String((err as { code: unknown }).code)
    : undefined;
}

function toReason(reason: 'missing' | 'refused' | 'too_large' | 'unreadable'): ReadFailure {
  return reason === 'too_large' ? 'too large' : reason;
}

function posixRelative(realRoot: string, real: string): string {
  return relative(realRoot, real).split(sep).join('/');
}

/**
 * Reads project documents off a clone. A clone is untrusted input: a document
 * counts only when its own path AND, for a symbolic link, the real target path
 * both pass `classifyDocumentPath`, and the file resolves inside the clone,
 * outside `.git/`, as a regular file of at most 256 KB.
 */
export class FsDocumentSource implements DocumentSource {
  async checkRoot(root: string): Promise<'ok' | 'missing' | 'unreadable'> {
    try {
      const real = await realpath(root);
      if (!(await stat(real)).isDirectory()) return 'unreadable';
      await readdir(real);
      return 'ok';
    } catch (err) {
      return code(err) === 'ENOENT' || code(err) === 'ENOTDIR' ? 'missing' : 'unreadable';
    }
  }

  async scan(root: string): Promise<ScanResult> {
    const state = await this.checkRoot(root);
    if (state !== 'ok') return { ok: false, reason: state };
    const realRoot = await realpath(root);
    const found: ScannedDocument[] = [];

    const walk = async (rel: string): Promise<void> => {
      let entries;
      try {
        entries = await readdir(rel === '' ? realRoot : join(realRoot, rel), {
          withFileTypes: true,
        });
      } catch {
        return; // an unreadable sub-folder is skipped, not fatal
      }
      const files: string[] = [];
      const dirs: string[] = [];
      for (const entry of entries) {
        const name = entry.name;
        if (name.startsWith('.') || name === 'node_modules') continue;
        const childRel = rel === '' ? name : `${rel}/${name}`;
        // Symlinked folders are neither followed nor listed (`isDirectory` is false for them).
        if (entry.isDirectory()) dirs.push(childRel);
        else if (entry.isFile() || entry.isSymbolicLink()) files.push(childRel);
      }
      const checked = await Promise.all(
        files.map(async (path): Promise<ScannedDocument | null> => {
          const own = classifyDocumentPath(path);
          if (own === null) return null;
          const resolved = await resolveContainedFile(realRoot, path, { maxBytes: MAX_DOCUMENT_BYTES });
          if (!resolved.ok) return null;
          // A link whose real target is not a project document (docs/env.md -> ../.env) is refused.
          if (classifyDocumentPath(posixRelative(realRoot, resolved.real)) === null) return null;
          return { path, source: own, sizeBytes: resolved.size, real: resolved.real, mtimeMs: resolved.mtimeMs };
        }),
      );
      for (const doc of checked) if (doc) found.push(doc);
      for (const dir of dirs) await walk(dir);
    };

    await walk('');
    return { ok: true, documents: found };
  }

  async read(root: string, path: string): Promise<ReadResult> {
    if (classifyDocumentPath(path) === null) return { ok: false, reason: 'refused' };
    const resolved = await resolveContainedFile(root, path, { maxBytes: MAX_DOCUMENT_BYTES });
    if (!resolved.ok) return { ok: false, reason: toReason(resolved.reason) };
    try {
      const realRoot = await realpath(root);
      if (classifyDocumentPath(posixRelative(realRoot, resolved.real)) === null) {
        return { ok: false, reason: 'refused' };
      }
    } catch {
      return { ok: false, reason: 'unreadable' };
    }
    const text = await readContainedText(root, path, { maxBytes: MAX_DOCUMENT_BYTES });
    if (!text.ok) return { ok: false, reason: toReason(text.reason) };
    return { ok: true, text: text.text };
  }
}
