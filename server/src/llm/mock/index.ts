import {
  EXTRACT_SYSTEM,
  extractMessage,
  INTERPRET_SYSTEM,
  interpretMessage,
  PLAN_SYSTEM,
  planMessage,
} from '../prompts.ts';
import type { AnalysisProvider, Reply } from '../provider.ts';
import { claimsFor } from './extract.ts';
import { interpretationFor } from './interpret.ts';
import { planFor } from './plan.ts';

/** Roughly four characters to a token. An estimate, and shown as one. */
const estimate = (text: string) => Math.ceil(text.length / 4);

function reply(prompt: string, content: unknown): Reply {
  const text = JSON.stringify(content);
  return { text, inputTokens: estimate(prompt), outputTokens: estimate(text) };
}

/**
 * Answers in the same format as a hosted model, through the same interface,
 * without a network. Its replies are parsed and checked exactly as strictly.
 */
export const mockProvider: AnalysisProvider = {
  name: 'mock',
  model: 'assay-rules-1',
  plan: async (input) => reply(PLAN_SYSTEM + planMessage(input), planFor(input)),
  extract: async (input) => reply(EXTRACT_SYSTEM + extractMessage(input), claimsFor(input)),
  interpret: async (input) =>
    reply(INTERPRET_SYSTEM + interpretMessage(input), interpretationFor(input)),
};
