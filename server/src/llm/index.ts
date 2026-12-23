import type { Config } from '../config.ts';
import { createAnthropicProvider } from './anthropic.ts';
import { mockProvider } from './mock/index.ts';
import { createOpenAiProvider } from './openai.ts';
import type { AnalysisProvider } from './provider.ts';

export function createProvider(config: Pick<Config, 'provider' | 'model'>): AnalysisProvider {
  if (config.provider === 'openai') return createOpenAiProvider(config.model);
  if (config.provider === 'anthropic') return createAnthropicProvider(config.model);
  return mockProvider;
}
