/** Secret key name of each LLM provider. Dependency-free: used by the container and the brief gateway. */
export const PROVIDER_KEY_NAMES = {
  openai: 'OPENAI_API_KEY',
  anthropic: 'ANTHROPIC_API_KEY',
  openrouter: 'OPENROUTER_API_KEY',
} as const;

export type ProviderId = keyof typeof PROVIDER_KEY_NAMES;
