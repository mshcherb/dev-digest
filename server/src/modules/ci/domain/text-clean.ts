// New for this repo: text from a CI artifact is untrusted. `jsonb` and `text` columns reject NUL, and a lone
// surrogate is valid JSON but not storable UTF-8 (AC-42). Pure functions, no I/O.

/** `toWellFormed` is ES2024; the server `lib` is ES2022, so it is reached through a cast. */
type WellFormed = { toWellFormed(): string };

/** Drops NUL and replaces lone surrogates with U+FFFD. */
export function cleanText(text: string): string {
  return (text.replaceAll('\u0000', '') as unknown as WellFormed).toWellFormed();
}

/** `cleanText` on every string of a JSON-like value, object keys included. */
export function cleanDeep<T>(value: T): T {
  if (typeof value === 'string') return cleanText(value) as T;
  if (Array.isArray(value)) return value.map((v) => cleanDeep(v)) as T;
  if (value !== null && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) out[cleanText(k)] = cleanDeep(v);
    return out as T;
  }
  return value;
}
