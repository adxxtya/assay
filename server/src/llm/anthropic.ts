import Anthropic from '@anthropic-ai/sdk';
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';
import type { z } from 'zod';
import {
  EXTRACT_SYSTEM,
  extractMessage,
  INTERPRET_SYSTEM,
  interpretMessage,
  PLAN_SYSTEM,
  planMessage,
} from './prompts.ts';
import { type AnalysisProvider, ProviderError, type Reply } from './provider.ts';
import { claimsSchema, interpretationSchema, planSchema } from './schemas.ts';

/** Claude behind the same interface as the mock. Everything downstream is unchanged. */
export function createAnthropicProvider(
  model: string,
  client: Anthropic = new Anthropic({ timeout: 120_000 }),
): AnalysisProvider {
  const ask = async (
    system: string,
    message: string,
    schema: z.ZodType,
    signal: AbortSignal,
  ): Promise<Reply> => {
    try {
      const response = await client.beta.messages.create(
        {
          model,
          max_tokens: 16_000,
          betas: ['server-side-fallback-2026-07-01'],
          fallbacks: 'default',
          system: [{ type: 'text', text: system, cache_control: { type: 'ephemeral' } }],
          messages: [{ role: 'user', content: message }],
          output_config: { effort: 'medium', format: betaZodOutputFormat(schema) },
        },
        { signal },
      );
      if (response.stop_reason !== 'end_turn') {
        throw new ProviderError(
          'reply_incomplete',
          response.stop_reason === 'max_tokens'
            ? 'The AI reply was cut off before it finished.'
            : 'The AI provider did not complete this request.',
        );
      }
      const { usage } = response;
      return {
        text: response.content.map((block) => (block.type === 'text' ? block.text : '')).join(''),
        inputTokens:
          usage.input_tokens +
          (usage.cache_read_input_tokens ?? 0) +
          (usage.cache_creation_input_tokens ?? 0),
        outputTokens: usage.output_tokens,
      };
    } catch (error) {
      throw translate(error);
    }
  };

  return {
    name: 'anthropic',
    model,
    plan: (input, signal) => ask(PLAN_SYSTEM, planMessage(input), planSchema, signal),
    extract: (input, signal) => ask(EXTRACT_SYSTEM, extractMessage(input), claimsSchema, signal),
    interpret: (input, signal) =>
      ask(INTERPRET_SYSTEM, interpretMessage(input), interpretationSchema, signal),
  };
}

/** Provider messages can carry account details, so none are passed on. */
function translate(error: unknown): unknown {
  if (error instanceof ProviderError || error instanceof Anthropic.APIUserAbortError) return error;
  if (error instanceof Anthropic.AuthenticationError) {
    return new ProviderError('provider_auth', 'The AI provider refused the credentials.');
  }
  if (error instanceof Anthropic.RateLimitError) {
    return new ProviderError(
      'provider_busy',
      'The AI provider is rate limiting. Try again shortly.',
    );
  }
  if (error instanceof Anthropic.APIError) {
    return new ProviderError('provider_failed', 'The AI provider could not complete this request.');
  }
  return error;
}
