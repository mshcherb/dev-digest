/** Longest text the runner puts into an artifact error or a log line. */
export const MAX_REDACTED_CHARS = 500;

/** Env variables whose values must never reach a log, an artifact or a posted text (AC-30). */
const SECRET_ENV_KEYS = ['OPENROUTER_API_KEY', 'GITHUB_TOKEN'] as const;

/**
 * Replace every non-empty secret value found in `env` with `***`, then cut the
 * result to 500 characters. The cut comes last so a secret straddling the cut
 * point cannot leave a partial value behind.
 */
export function redact(text: string, env: Record<string, string | undefined>): string {
  let out = text;
  for (const key of SECRET_ENV_KEYS) {
    const value = env[key];
    if (value) out = out.split(value).join('***');
  }
  return out.length > MAX_REDACTED_CHARS ? out.slice(0, MAX_REDACTED_CHARS) : out;
}
