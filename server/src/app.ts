import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import type { Health } from '@assay/shared';
import express, { type Express, type RequestHandler } from 'express';
import { rateLimit } from 'express-rate-limit';
import helmet from 'helmet';
import type { Config } from './config.ts';
import { AnalysisStore } from './db/analyses.ts';
import type { Database } from './db/database.ts';
import { DocumentStore } from './db/documents.ts';
import { AppError } from './errors.ts';
import type { AnalysisProvider } from './llm/provider.ts';
import { analysisRoutes } from './routes/analyses.ts';
import { documentRoutes } from './routes/documents.ts';
import { errorHandler } from './routes/errors.ts';
import { sampleRoutes } from './routes/samples.ts';

export function createApp(config: Config, database: Database, provider: AnalysisProvider): Express {
  const documents = new DocumentStore(database);
  const analyses = new AnalysisStore(database, documents);
  const app = express();
  app.disable('x-powered-by');

  app.use((_request, response, next) => {
    response.locals.requestId = randomUUID();
    response.setHeader('X-Request-Id', response.locals.requestId);
    next();
  });
  // Styles come from one file, so nothing needs to be allowed inline.
  app.use(helmet({ contentSecurityPolicy: { directives: { styleSrc: ["'self'"] } } }));
  app.use('/api', sameOriginOnly(config));

  app.use('/api', limitRequests(config.rateLimitPerMinute, false));
  app.use('/api', limitRequests(config.rateLimitPerMinute * READS_PER_WRITE, true));
  app.use('/api/analyses', express.json({ limit: '16kb' }));

  app.get('/api/health', (_request, response) => {
    const health: Health = { status: 'ok', provider: provider.name, model: provider.model };
    response.json(health);
  });
  app.use('/api/documents', documentRoutes(documents, config.extractionTimeoutMs));
  app.use('/api/samples', sampleRoutes(documents, config.samplesDir, config.extractionTimeoutMs));
  app.use(
    '/api/analyses',
    analysisRoutes({ provider, documents, analyses, chunkChars: config.chunkChars }),
  );
  app.use('/api', () => {
    throw new AppError(404, 'not_found', 'There is nothing at this address.');
  });
  // After `pnpm build`, one process serves both halves.
  if (existsSync(config.clientDist)) {
    app.use(express.static(config.clientDist));
    // Every page has its own address, and the client decides what to show there.
    app.get(/^[^.]*$/, (_request, response) => {
      response.sendFile('index.html', { root: config.clientDist });
    });
  }
  app.use(errorHandler);
  return app;
}

/** Reading is cheap but not free: reopening an analysis works its comparison out again. */
const READS_PER_WRITE = 10;

const limitRequests = (limit: number, reads: boolean): RequestHandler =>
  rateLimit({
    windowMs: 60_000,
    limit,
    standardHeaders: true,
    legacyHeaders: false,
    skip: (request) => (request.method === 'GET') !== reads,
    handler: (_request, _response, next) =>
      next(
        new AppError(
          429,
          'rate_limited',
          'Too many requests in a short time. Wait a minute and try again.',
        ),
      ),
  });

/**
 * There are no accounts, so any web page the user visits could otherwise post
 * to this port from their browser. Checking Host as well stops a hostile name
 * that resolves to 127.0.0.1.
 */
function sameOriginOnly(config: Config): RequestHandler {
  const clientHost = new URL(config.clientOrigin).host;
  return (request, _response, next) => {
    const host = request.headers.host ?? '';
    const { origin } = request.headers;
    const local = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(host);
    const known = local || host === clientHost;
    const allowed = !origin || origin === config.clientOrigin || origin === `http://${host}`;
    if (known && allowed) return next();
    next(new AppError(403, 'origin_refused', 'Requests from this origin are not accepted.'));
  };
}
