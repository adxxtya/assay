import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import { MAX_LINE } from './extract/types.ts';

const repositoryRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

const DEFAULT_MODELS = {
  mock: '',
  openai: 'gpt-6.1-terra',
  anthropic: 'claude-opus-5-6',
};

const environmentSchema = z.object({
  API_PORT: z.coerce.number().int().min(0).max(65535).default(4000),
  HOST: z.string().default('127.0.0.1'),
  CLIENT_ORIGIN: z.url().default('http://localhost:5173'),
  DATABASE_PATH: z.string().default('data/assay.db'),
  LLM_PROVIDER: z.enum(['mock', 'openai', 'anthropic']).default('mock'),
  LLM_MODEL: z.string().optional(),
  CHUNK_CHARS: z.coerce.number().int().min(MAX_LINE).max(200_000).default(12_000),
  EXTRACTION_TIMEOUT_MS: z.coerce.number().int().min(100).default(30_000),
  RATE_LIMIT_PER_MINUTE: z.coerce.number().int().min(1).default(60),
});

export interface Config {
  port: number;
  host: string;
  clientOrigin: string;
  databasePath: string;
  provider: keyof typeof DEFAULT_MODELS;
  model: string;
  chunkChars: number;
  extractionTimeoutMs: number;
  rateLimitPerMinute: number;
  samplesDir: string;
  clientDist: string;
}

export function loadConfig(environment: NodeJS.ProcessEnv = process.env): Config {
  const parsed = environmentSchema.safeParse(environment);
  if (!parsed.success) {
    throw new Error(`Invalid environment:\n${z.prettifyError(parsed.error)}`);
  }
  const env = parsed.data;
  return {
    port: env.API_PORT,
    host: env.HOST,
    clientOrigin: env.CLIENT_ORIGIN,
    databasePath:
      env.DATABASE_PATH === ':memory:'
        ? env.DATABASE_PATH
        : path.resolve(repositoryRoot, env.DATABASE_PATH),
    provider: env.LLM_PROVIDER,
    model: env.LLM_MODEL || DEFAULT_MODELS[env.LLM_PROVIDER],
    chunkChars: env.CHUNK_CHARS,
    extractionTimeoutMs: env.EXTRACTION_TIMEOUT_MS,
    rateLimitPerMinute: env.RATE_LIMIT_PER_MINUTE,
    samplesDir: path.join(repositoryRoot, 'samples'),
    clientDist: path.join(repositoryRoot, 'client/dist'),
  };
}
