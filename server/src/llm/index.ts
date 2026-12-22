import type { Config } from '../config.ts';
import { createAnthropicProvider } from './anthropic.ts';
import { mockProvider } from './mock/index.ts';
import type { AnalysisProvider } from './provider.ts';

export function createProvider(config: Pick<Config, 'provider' | 'model'>): AnalysisProvider {
  return config.provider === 'anthropic' ? createAnthropicProvider(config.model) : mockProvider;
}
