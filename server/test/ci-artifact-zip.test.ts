/** The artifact zip reader (AC-38, AC-39, AC-87, AC-101, NFR-04): hostile zips are rejected with a named rule. */
import { describe, expect, it } from 'vitest';
import { ArtifactZipReader } from '../src/modules/ci/infrastructure/artifact-zip.reader.js';
import { RULES } from '../src/modules/ci/domain/ingest-rules.js';
import { artifactFixture, declareSize, digestOf, resultZip, zipOf, RESULT_FILE } from './helpers/ci-fixtures.js';

const reader = new ArtifactZipReader();
const json = JSON.stringify(artifactFixture());

describe('ArtifactZipReader', () => {
  it('AC-101: a good zip with no reported digest is accepted and marked digest unavailable', () => {
    const out = reader.read(resultZip(), null);
    // accepted, the digest was not available
    expect(out).toMatchObject({ ok: true, digest: 'unavailable', artifact: { agent_slug: 'reviewer' } });
  });

  it('AC-38: a matching digest (with the sha256: prefix) is accepted and marked matched', () => {
    const zip = resultZip();
    // the prefix is stripped before the comparison
    expect(reader.read(zip, digestOf(zip))).toMatchObject({ ok: true, digest: 'matched' });
  });

  it('AC-38: a digest that differs from the downloaded bytes is rejected', () => {
    const zip = resultZip();
    const other = digestOf(resultZip(artifactFixture({ score: 1 })));
    // rejected with the digest rule
    expect(reader.read(zip, other)).toEqual({ ok: false, rule: RULES.digest });
  });

  it.each([
    ['an extra file', { [RESULT_FILE]: json, 'notes.txt': 'x' }],
    ['two entries (a directory and the file)', { 'dir/': '', [RESULT_FILE]: json }],
    ['a nested path', { [`dir/${RESULT_FILE}`]: json }],
    ['a renamed entry', { 'result.json': json }],
    ['a different case', { 'Devdigest-Result.json': json }],
  ])('AC-87: %s is rejected', (_name, entries) => {
    // the layout rule, never the content
    expect(reader.read(zipOf(entries), null)).toEqual({ ok: false, rule: RULES.zipLayout });
  });

  it('AC-87: a zip with no entry is rejected', () => {
    // an empty zip is two signatures; the layout rule names it
    expect(reader.read(zipOf({}), null)).toEqual({ ok: false, rule: RULES.zipLayout });
  });

  it('AC-39: a zip over 1 MB is rejected before anything is inflated', () => {
    // incompressible-looking bytes are not needed: the size of the download decides
    expect(reader.read(new Uint8Array(1024 * 1024 + 1), null)).toEqual({ ok: false, rule: RULES.zipTooLarge });
  });

  it('NFR-04: a bomb that declares a small size stops at 2 MB of real output', () => {
    const bomb = zipOf({ [RESULT_FILE]: ' '.repeat(3 * 1024 * 1024) });
    const lying = declareSize(bomb, 100);
    // the declared 100 bytes are ignored: the real output counts
    expect(reader.read(lying, null)).toEqual({ ok: false, rule: RULES.resultTooLarge });
  });

  it('AC-39: a 1 MB result (inside the 2 MB limit) is still read', () => {
    const pad = (n: number) => JSON.stringify({ ...artifactFixture(), pad: ' '.repeat(n) });
    const under = zipOf({ [RESULT_FILE]: pad(1024 * 1024) });
    // 1 MB of text passes the size rule (the schema still accepts the unknown key)
    expect(reader.read(under, null).ok).toBe(true);
  });

  it('AC-37: text that is not JSON, or JSON of the wrong shape, is rejected with its own rule', () => {
    // two different rules
    expect([
      reader.read(zipOf({ [RESULT_FILE]: 'not json' }), null),
      reader.read(zipOf({ [RESULT_FILE]: JSON.stringify({ schema_version: 1 }) }), null),
    ]).toEqual([
      { ok: false, rule: RULES.json },
      { ok: false, rule: RULES.schema },
    ]);
  });

  it('AC-87: bytes that are not a zip are rejected as unreadable', () => {
    // no end-of-central-directory record
    expect(reader.read(new Uint8Array(64), null)).toEqual({ ok: false, rule: RULES.zipCorrupt });
  });
});
