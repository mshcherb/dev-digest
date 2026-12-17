import type { SecretsProvider } from '@devdigest/shared';
import { PROVIDER_KEY_NAMES } from '../../../adapters/llm/provider-keys.js';
import type { ModelKeys, ProviderName } from '../application/ports.js';
import { providerKeyMissing } from '../domain/errors.js';

/** Reads the provider keys from the secrets store; a missing key is the existing `config_error`. */
export class EvalModelKeys implements ModelKeys {
  constructor(private readonly secrets: SecretsProvider) {}

  async ensureConfigured(provider: ProviderName): Promise<void> {
    await this.keyFor(provider);
  }

  async keyFor(provider: ProviderName): Promise<string> {
    const key = await this.secrets.get(PROVIDER_KEY_NAMES[provider]);
    if (!key) throw providerKeyMissing(provider);
    return key;
  }
}
