import { type DocumentDetail, LIMITS, type UploadResponse } from '@assay/shared';
import { Router } from 'express';
import multer from 'multer';
import { z } from 'zod';
import type { DocumentStore } from '../db/documents.ts';
import { AppError } from '../errors.ts';
import { intake } from '../intake/intake.ts';

/** Files stay in memory. Nothing uploaded is ever written to disk or served back. */
const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: LIMITS.maxFileBytes,
    files: LIMITS.maxFilesPerUpload,
    fields: 0,
    parts: LIMITS.maxFilesPerUpload,
  },
  defParamCharset: 'utf8',
});

export function parseId(value: unknown): string {
  const parsed = z.uuid().safeParse(value);
  if (!parsed.success) throw new AppError(400, 'invalid_id', 'That is not a valid id.');
  return parsed.data;
}

export function documentRoutes(documents: DocumentStore, extractionTimeoutMs: number): Router {
  const router = Router();

  router.get('/', (_request, response) => {
    response.json(documents.list());
  });

  router.post('/', upload.array('files'), async (request, response) => {
    const files = Array.isArray(request.files) ? request.files : [];
    if (files.length === 0) throw new AppError(400, 'no_files', 'Choose at least one file.');
    const result: UploadResponse = await intake(
      files.map((file) => ({ name: file.originalname, bytes: file.buffer })),
      documents,
      extractionTimeoutMs,
    );
    response.status(result.accepted.length > 0 ? 201 : 200).json(result);
  });

  router.get('/:id', (request, response) => {
    const document: DocumentDetail | null = documents.find(parseId(request.params.id));
    if (!document)
      throw new AppError(404, 'document_not_found', 'That document is no longer here.');
    response.json(document);
  });

  router.delete('/:id', (request, response) => {
    if (!documents.remove(parseId(request.params.id))) {
      throw new AppError(404, 'document_not_found', 'That document is no longer here.');
    }
    response.status(204).end();
  });

  return router;
}
