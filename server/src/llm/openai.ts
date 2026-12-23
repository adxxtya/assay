import OpenAI from 'openai';
import { zodTextFormat } from 'openai/helpers/zod';
import type { z } from 'zod';
import {
  EXTRACT_SYSTEM,
  extractMessage,
  INTERPRET_SYSTEM,
  interpretMessage,
  PLAN_SYSTEM,
  planMessage,
} from './prompts.ts';
import { type AnalysisProvider, ProviderError, type Reply, safeError } from './provider.ts';
import { claimsSchema, interpretationSchema, planSchema } from './schemas.ts';

/** OpenAI behind the same interface as the mock. Everything downstream is unchanged. */
export function createOpenAiProvider(
  model: string,
  client: OpenAI = new OpenAI({ timeout: 120_000 }),
): AnalysisProvider {
  const ask = async (
    instructions: string,
    input: string,
    schema: z.ZodType,
    signal: AbortSignal,
  ): Promise<Reply> => {
    try {
      const response = await client.responses.create(
        {
          model,
          instructions,
          input,
          max_output_tokens: 16_000,
          reasoning: { effort: 'low' },
          text: { format: zodTextFormat(schema, 'reply') },
          // The default keeps every request, and so the documents, on their servers for later.
          store: false,
        },
        { signal },
      );
      if (response.status !== 'completed' || !response.output_text) {
        throw new ProviderError(
          'reply_incomplete',
          response.incomplete_details?.reason === 'max_output_tokens'
            ? 'The AI reply was cut off before it finished.'
            : 'The AI provider did not complete this request.',
        );
      }
      return {
        text: response.output_text,
        inputTokens: response.usage?.input_tokens ?? 0,
        outputTokens: response.usage?.output_tokens ?? 0,
      };
    } catch (error) {
      if (error instanceof OpenAI.APIError && error.code === 'insufficient_quota') {
        throw new ProviderError(
          'provider_no_credit',
          'The AI provider account has no credit left.',
        );
      }
      throw safeError(error, OpenAI);
    }
  };

  return {
    name: 'openai',
    model,
    plan: (input, signal) => ask(PLAN_SYSTEM, planMessage(input), planSchema, signal),
    extract: (input, signal) => ask(EXTRACT_SYSTEM, extractMessage(input), claimsSchema, signal),
    interpret: (input, signal) =>
      ask(INTERPRET_SYSTEM, interpretMessage(input), interpretationSchema, signal),
  };
}
