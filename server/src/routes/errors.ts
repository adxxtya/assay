import type { ApiError } from '@assay/shared';
import type { ErrorRequestHandler } from 'express';
import multer from 'multer';
import { AppError } from '../errors.ts';
import { ProviderError } from '../llm/provider.ts';

const UPLOAD_ERRORS: Partial<Record<multer.ErrorCode, [number, string, string]>> = {
  LIMIT_FILE_SIZE: [
    413,
    'too_large',
    'One of these files is over the 10 MB limit. Nothing was uploaded.',
  ],
  LIMIT_FILE_COUNT: [413, 'too_many_files', 'Upload at most 10 files at a time.'],
  LIMIT_PART_COUNT: [413, 'too_many_files', 'Upload at most 10 files at a time.'],
};

/** Known errors explain themselves. Anything else is logged here and kept from the client. */
export function describeError(
  error: unknown,
  requestId: string,
): { status: number; body: ApiError } {
  const known = (status: number, code: string, message: string) => ({
    status,
    body: { code, message, requestId },
  });
  if (error instanceof AppError) return known(error.status, error.code, error.message);
  if (error instanceof ProviderError) return known(502, error.code, error.message);
  if (error instanceof multer.MulterError) {
    return known(
      ...(UPLOAD_ERRORS[error.code] ?? [400, 'invalid_upload', 'This upload could not be read.']),
    );
  }
  // Body parsing and multipart failures carry a 4xx status of their own.
  const status = (error as { status?: unknown } | null)?.status;
  if (typeof status === 'number' && status >= 400 && status < 500) {
    return known(status, 'invalid_request', 'The request could not be read.');
  }
  console.error(`[${requestId}]`, error);
  return known(500, 'internal_error', 'Something went wrong on our side. Try again.');
}

export const errorHandler: ErrorRequestHandler = (error, _request, response, next) => {
  if (response.headersSent) return next(error);
  const { status, body } = describeError(error, response.locals.requestId);
  response.status(status).json(body);
};
