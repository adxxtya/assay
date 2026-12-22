import { type AnalysisStreamEvent, analysisRequestSchema } from '@assay/shared';
import { Router } from 'express';
import { AppError } from '../errors.ts';
import { type AnalyseDependencies, analyse } from '../pipeline/analyse.ts';
import { parseId } from './documents.ts';
import { describeError } from './errors.ts';

export function analysisRoutes(dependencies: AnalyseDependencies): Router {
  const router = Router();
  const { analyses } = dependencies;

  router.get('/', (_request, response) => {
    response.json(analyses.list());
  });

  router.get('/:id', (request, response) => {
    const analysis = analyses.find(parseId(request.params.id));
    if (!analysis)
      throw new AppError(404, 'analysis_not_found', 'That analysis is no longer here.');
    response.json(analysis);
  });

  /** Streams one JSON object per line: each stage as it really finishes, then the result. */
  router.post('/', async (request, response) => {
    const parsed = analysisRequestSchema.safeParse(request.body);
    if (!parsed.success) {
      throw new AppError(
        400,
        'invalid_request',
        parsed.error.issues[0]?.message ?? 'The request is not valid.',
      );
    }
    const gone = new AbortController();
    response.on('close', () => gone.abort());
    response.setHeader('Content-Type', 'application/x-ndjson; charset=utf-8');
    response.setHeader('Cache-Control', 'no-store');
    response.setHeader('X-Accel-Buffering', 'no');
    const send = (event: AnalysisStreamEvent) => {
      if (!response.writableEnded && !gone.signal.aborted)
        response.write(`${JSON.stringify(event)}\n`);
    };
    try {
      const analysis = await analyse(
        parsed.data,
        dependencies,
        (event) => send({ type: 'stage', event }),
        gone.signal,
      );
      send({ type: 'result', analysis });
    } catch (error) {
      if (gone.signal.aborted) return;
      send({ type: 'error', error: describeError(error, response.locals.requestId).body });
    }
    response.end();
  });

  return router;
}
