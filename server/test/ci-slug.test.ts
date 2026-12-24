// Covers:
// - slugify derives a filesystem-safe slug from a name (diacritics, case, separator runs, trimming, fallback) (AC-02)
// - disambiguateSlug picks the smallest free -N suffix deterministically (AC-03)
// - slugFromName gives two skills named "Auth" and "auth!" distinct slugs (AC-03)
import { describe, expect, it } from 'vitest';
import {
  SLUG_PATTERN,
  disambiguateSlug,
  slugFromName,
  slugify,
} from '../src/modules/ci/domain/slug.js';

describe('slugify', () => {
  it('AC-02: derives the exact slugs from the spec examples', () => {
    // Expected: diacritics removed, lowercased, runs of non-alphanumerics become one "-",
    // edges trimmed, "agent" when nothing is left.
    expect(slugify('Security Reviewer')).toBe('security-reviewer');
    expect(slugify('Ünïcode  ++ Bot')).toBe('unicode-bot');
    expect(slugify('+++')).toBe('agent');
  });

  it('AC-02: the slug matches SLUG_PATTERN and is stable across repeat calls', () => {
    const first = slugify('My Cool Agent!!');
    expect(first).toBe('my-cool-agent');
    expect(slugify('My Cool Agent!!')).toBe(first);
    expect(SLUG_PATTERN.test(first)).toBe(true);
  });

  it('AC-02: collapses punctuation and whitespace runs and trims leading and trailing hyphens', () => {
    expect(slugify('  --Weird__Name??--  ')).toBe('weird-name');
  });

  it('AC-02: falls back to "agent" for names that normalize to nothing', () => {
    expect(slugify('!!!???')).toBe('agent');
    expect(slugify('')).toBe('agent');
  });

  it('AC-02: never starts with a hyphen', () => {
    const slug = slugify('---123-abc');
    expect(slug).toBe('123-abc');
    expect(SLUG_PATTERN.test(slug)).toBe(true);
  });
});

describe('disambiguateSlug', () => {
  it('AC-03: returns the base slug unchanged when it is free', () => {
    expect(disambiguateSlug('security-reviewer', [])).toBe('security-reviewer');
  });

  it('AC-03: appends -2, -3, ... for collisions', () => {
    const used = new Set(['security-reviewer', 'security-reviewer-2']);
    expect(disambiguateSlug('security-reviewer', used)).toBe('security-reviewer-3');
  });

  it('AC-03: picks the smallest free suffix, deterministically', () => {
    const used = ['agent', 'agent-2', 'agent-4'];
    // agent-3 is free even though agent-4 is taken.
    expect(disambiguateSlug('agent', used)).toBe('agent-3');
    expect(disambiguateSlug('agent', used)).toBe('agent-3');
  });

  it('AC-03: the disambiguated slug still matches SLUG_PATTERN', () => {
    expect(SLUG_PATTERN.test(disambiguateSlug('agent', ['agent']))).toBe(true);
  });
});

describe('slugFromName', () => {
  it('AC-03: slugifies and disambiguates in one call', () => {
    expect(slugFromName('Security Reviewer', ['security-reviewer'])).toBe('security-reviewer-2');
    expect(slugFromName('Security Reviewer')).toBe('security-reviewer');
  });

  it('AC-03: skills "Auth" and "auth!" in link order get two distinct slugs', () => {
    const used = new Set<string>();
    const first = slugFromName('Auth', used);
    used.add(first);
    const second = slugFromName('auth!', used);
    used.add(second);

    // Expected: both normalize to "auth"; the second one gets the next free suffix.
    expect(first).toBe('auth');
    expect(second).toBe('auth-2');
    expect(used.size).toBe(2);
  });
});
