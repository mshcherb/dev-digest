import { describe, it, expect } from 'vitest';
import { redact } from './redact.js';

describe('redact', () => {
  it('AC-30: replaces both secret values with *** wherever they appear', () => {
    const env = { OPENROUTER_API_KEY: 'sk-or-secret-1', GITHUB_TOKEN: 'ghs_secret_2' };
    const out = redact('call failed with sk-or-secret-1 and ghs_secret_2, again sk-or-secret-1', env);
    // Expected: no secret is left and the structure of the text is kept.
    expect(out).toBe('call failed with *** and ***, again ***');
  });

  it('AC-30: empty or missing secrets replace nothing', () => {
    expect(redact('plain text', { OPENROUTER_API_KEY: '', GITHUB_TOKEN: undefined })).toBe('plain text');
  });

  it('AC-30: other env values are left alone', () => {
    expect(redact('keep OTHER_VALUE', { OTHER: 'OTHER_VALUE' })).toBe('keep OTHER_VALUE');
  });

  it('AC-30: the text is cut to 500 characters', () => {
    const out = redact('x'.repeat(900), {});
    expect(out).toHaveLength(500);
  });

  it('AC-30: a secret across the cut point does not survive as a prefix', () => {
    const secret = 'S'.repeat(40);
    // The secret starts at char 480, so it crosses the 500 limit before redaction.
    const out = redact(`${'a'.repeat(480)}${secret}`, { GITHUB_TOKEN: secret });
    expect(out).toBe(`${'a'.repeat(480)}***`);
  });
});
