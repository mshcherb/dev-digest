/**
 * Reads the result of one downloaded CI artifact zip. The zip is untrusted: only one entry named exactly
 * `devdigest-result.json` is accepted, it is inflated in small steps and stopped at 2 MB of real output (the
 * declared size is not trusted), and the SHA-256 of the downloaded bytes is compared with GitHub's digest.
 * ZIP64, encrypted and multi-disk archives are rejected. Nothing touches the disk.
 */
import { createHash } from 'node:crypto';
import { Inflate } from 'fflate';
import { CiResultArtifact } from '@devdigest/shared';
import type { ArtifactReader, ArtifactReadOutcome } from '../application/ports.js';
import { CI_RESULT_FILE_NAME } from '../domain/constants.js';
import { MAX_RESULT_BYTES, MAX_ZIP_BYTES, RULES } from '../domain/ingest-rules.js';

const END_SIGNATURE = 0x06054b50;
const CENTRAL_SIGNATURE = 0x02014b50;
const LOCAL_SIGNATURE = 0x04034b50;
const END_BYTES = 22;
const CENTRAL_BYTES = 46;
const LOCAL_BYTES = 30;
const MAX_COMMENT_BYTES = 0xffff;
const STORED = 0;
const DEFLATED = 8;
/** Compressed bytes fed per step: deflate expands at most ~1032×, so about 1 MB of output per step. */
const INFLATE_STEP_BYTES = 1024;

class Rejected extends Error {
  constructor(readonly rule: string) {
    super(rule);
  }
}

interface CentralRecord {
  name: string;
  flags: number;
  method: number;
  compressedSize: number;
  localOffset: number;
}

export class ArtifactZipReader implements ArtifactReader {
  read(zip: Uint8Array, githubDigest: string | null): ArtifactReadOutcome {
    try {
      if (zip.byteLength > MAX_ZIP_BYTES) throw new Rejected(RULES.zipTooLarge);
      const digest = checkDigest(zip, githubDigest);
      const bytes = readEntry(zip, singleEntry(zip));
      let json: unknown;
      try {
        json = JSON.parse(new TextDecoder('utf-8').decode(bytes));
      } catch {
        throw new Rejected(RULES.json);
      }
      const parsed = CiResultArtifact.safeParse(json);
      if (!parsed.success) throw new Rejected(RULES.schema);
      return { ok: true, artifact: parsed.data, digest };
    } catch (err) {
      if (err instanceof Rejected) return { ok: false, rule: err.rule };
      throw err;
    }
  }
}

/** AC-38 / AC-101: a reported digest must match the bytes read; none reported is accepted and noted. */
function checkDigest(zip: Uint8Array, githubDigest: string | null): 'matched' | 'unavailable' {
  if (githubDigest === null) return 'unavailable';
  const expected = githubDigest.replace(/^sha256:/i, '').toLowerCase();
  const actual = createHash('sha256').update(zip).digest('hex');
  if (actual !== expected) throw new Rejected(RULES.digest);
  return 'matched';
}

/** AC-87: the central directory must list exactly one entry, named `devdigest-result.json`. */
function singleEntry(data: Uint8Array): CentralRecord {
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const end = findEnd(view);
  const total = view.getUint16(end + 10, true);
  const disk = view.getUint16(end + 4, true);
  if (disk !== 0 || total === 0 || total === 0xffff) throw new Rejected(total === 0 ? RULES.zipLayout : RULES.zipCorrupt);
  if (total !== 1) throw new Rejected(RULES.zipLayout);
  const at = view.getUint32(end + 16, true);
  if (at + CENTRAL_BYTES > end || view.getUint32(at, true) !== CENTRAL_SIGNATURE) throw new Rejected(RULES.zipCorrupt);
  const nameLength = view.getUint16(at + 28, true);
  if (at + CENTRAL_BYTES + nameLength > end) throw new Rejected(RULES.zipCorrupt);
  const name = new TextDecoder('utf-8').decode(data.subarray(at + CENTRAL_BYTES, at + CENTRAL_BYTES + nameLength));
  if (name !== CI_RESULT_FILE_NAME) throw new Rejected(RULES.zipLayout);
  return {
    name,
    flags: view.getUint16(at + 8, true),
    method: view.getUint16(at + 10, true),
    compressedSize: view.getUint32(at + 20, true),
    localOffset: view.getUint32(at + 42, true),
  };
}

function findEnd(view: DataView): number {
  const last = view.byteLength - END_BYTES;
  for (let at = last; at >= 0 && last - at <= MAX_COMMENT_BYTES; at--) {
    if (view.getUint32(at, true) === END_SIGNATURE) return at;
  }
  throw new Rejected(RULES.zipCorrupt);
}

/** Inflates the entry, counting the bytes it really produces. */
function readEntry(data: Uint8Array, record: CentralRecord): Uint8Array {
  if (record.flags & 1) throw new Rejected(RULES.zipCorrupt);
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const at = record.localOffset;
  if (at + LOCAL_BYTES > data.byteLength || view.getUint32(at, true) !== LOCAL_SIGNATURE) throw new Rejected(RULES.zipCorrupt);
  const start = at + LOCAL_BYTES + view.getUint16(at + 26, true) + view.getUint16(at + 28, true);
  const stop = start + record.compressedSize;
  if (stop > data.byteLength) throw new Rejected(RULES.zipCorrupt);
  const compressed = data.subarray(start, stop);

  if (record.method === STORED) {
    if (compressed.byteLength > MAX_RESULT_BYTES) throw new Rejected(RULES.resultTooLarge);
    return compressed;
  }
  if (record.method !== DEFLATED) throw new Rejected(RULES.zipCorrupt);

  const chunks: Uint8Array[] = [];
  let length = 0;
  const inflate = new Inflate((chunk) => {
    length += chunk.byteLength;
    if (length > MAX_RESULT_BYTES) throw new Rejected(RULES.resultTooLarge);
    chunks.push(chunk);
  });
  try {
    let offset = 0;
    do {
      const next = offset + INFLATE_STEP_BYTES;
      inflate.push(compressed.subarray(offset, next), next >= compressed.byteLength);
      offset = next;
    } while (offset < compressed.byteLength);
  } catch (err) {
    if (err instanceof Rejected) throw err;
    // fflate errors carry a numeric code
    if (typeof (err as { code?: unknown }).code === 'number') throw new Rejected(RULES.zipCorrupt);
    throw err;
  }
  const out = new Uint8Array(length);
  let written = 0;
  for (const chunk of chunks) {
    out.set(chunk, written);
    written += chunk.byteLength;
  }
  return out;
}
