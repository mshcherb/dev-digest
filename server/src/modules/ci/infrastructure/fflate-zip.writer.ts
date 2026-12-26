// New for this repo: deterministic zip of the export files (AC-24).
import { strToU8, zipSync, type Zippable } from 'fflate';
import type { ArchiveWriter } from '../application/ports.js';

/** Fixed entry time: the same files always give the same bytes. */
const FIXED_MTIME = new Date('2020-01-01T00:00:00Z');

export class FflateZipWriter implements ArchiveWriter {
  zip(files: readonly { path: string; contents: string }[]): Uint8Array {
    const entries: Zippable = {};
    // Insertion order of the object keys is the order of the entries.
    for (const f of files) entries[f.path] = strToU8(f.contents);
    return zipSync(entries, { mtime: FIXED_MTIME });
  }
}
