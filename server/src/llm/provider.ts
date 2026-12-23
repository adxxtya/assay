import type {
  AnalysisPlan,
  ComparisonRow,
  DocumentKind,
  Fact,
  Segment,
  Subject,
} from '@assay/shared';
import type { z } from 'zod';

export interface PlanInput {
  instruction: string;
  documents: { tag: string; name: string; kind: DocumentKind }[];
}

/** One part of one document. A provider is never handed two documents at once. */
export interface ExtractInput {
  instruction: string;
  document: { id: string; name: string; kind: DocumentKind };
  segments: Segment[];
}

/** Verified facts and computed comparisons. Raw document text never gets this far. */
export interface InterpretInput {
  instruction: string;
  plan: AnalysisPlan;
  documents: { id: string; tag: string; name: string; kind: DocumentKind }[];
  subjects: Subject[];
  facts: Fact[];
  comparison: ComparisonRow[];
}

/** `text` is JSON by request, and by nothing stronger than request. */
export interface Reply {
  text: string;
  inputTokens: number;
  outputTokens: number;
}

export interface AnalysisProvider {
  name: string;
  model: string;
  plan(input: PlanInput, signal: AbortSignal): Promise<Reply>;
  extract(input: ExtractInput, signal: AbortSignal): Promise<Reply>;
  interpret(input: InterpretInput, signal: AbortSignal): Promise<Reply>;
}

export class ProviderError extends Error {
  readonly code: string;
  constructor(code: string, message: string) {
    super(message);
    this.name = 'ProviderError';
    this.code = code;
  }
}

type ErrorClass = abstract new (...args: never[]) => Error;

/** The error classes both SDKs export under the same names. */
interface SdkErrors {
  APIUserAbortError: ErrorClass;
  AuthenticationError: ErrorClass;
  RateLimitError: ErrorClass;
  APIError: ErrorClass;
}

/** Provider messages can carry account details, so none are passed on. */
export function safeError(error: unknown, sdk: SdkErrors): unknown {
  if (error instanceof ProviderError || error instanceof sdk.APIUserAbortError) return error;
  if (error instanceof sdk.AuthenticationError) {
    return new ProviderError('provider_auth', 'The AI provider refused the credentials.');
  }
  if (error instanceof sdk.RateLimitError) {
    return new ProviderError(
      'provider_busy',
      'The AI provider is rate limiting. Try again shortly.',
    );
  }
  if (error instanceof sdk.APIError) {
    return new ProviderError('provider_failed', 'The AI provider could not complete this request.');
  }
  return error;
}

export function parseReply<T>(schema: z.ZodType<T>, reply: Reply): T {
  let json: unknown;
  try {
    json = JSON.parse(reply.text);
  } catch {
    throw new ProviderError('reply_not_json', 'The AI reply was not valid JSON.');
  }
  const parsed = schema.safeParse(json);
  if (!parsed.success) {
    throw new ProviderError('reply_wrong_shape', 'The AI reply did not have the expected shape.');
  }
  return parsed.data;
}
