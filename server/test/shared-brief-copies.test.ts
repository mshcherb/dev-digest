import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('shared brief contract copies', () => {
  it('AC-31: server and client brief.ts are byte-identical', () => {
    const server = readFileSync(resolve(__dirname, '../src/vendor/shared/contracts/brief.ts'));
    const client = readFileSync(resolve(__dirname, '../../client/src/vendor/shared/contracts/brief.ts'));
    expect(client.equals(server)).toBe(true);
  });
});
