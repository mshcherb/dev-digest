import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { REVIEWER_CORE_VERSION } from './version';

describe('version', () => {
  it('AC-28: REVIEWER_CORE_VERSION equals the version in reviewer-core/package.json', () => {
    // Read through fs, not an import, so the runner source has no path into another package.
    const file = path.resolve(__dirname, '../../reviewer-core/package.json');
    const pkg = JSON.parse(readFileSync(file, 'utf8')) as { version: string };
    expect(REVIEWER_CORE_VERSION).toBe(pkg.version);
  });
});
