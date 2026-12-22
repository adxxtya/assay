import { Worker } from 'node:worker_threads';
import type { DocumentFormat } from '@assay/shared';
import { RejectedFile } from '../errors.ts';
import { createLimiter } from '../limiter.ts';
import type { Extraction } from './types.ts';
import type { WorkerInput, WorkerOutput } from './worker.ts';

/**
 * The heap limit below does not cover WebAssembly memory, which OCR and image
 * decoding use, so the number of parsers running at once is bounded too.
 */
const slots = createLimiter(2);

export const extract = (
  format: DocumentFormat,
  bytes: Uint8Array,
  timeoutMs: number,
): Promise<Extraction> => slots(() => extractInThread(format, bytes, timeoutMs));

export const WORKER_OPTIONS = {
  resourceLimits: { maxOldGenerationSizeMb: 512 },
  // The parsers have no business seeing credentials.
  env: {},
  execArgv: [],
};

/**
 * Parses an untrusted file in its own thread with a memory ceiling and a
 * deadline. A timeout in the main thread could not interrupt a parser stuck in
 * a loop; terminating its thread can.
 */
function extractInThread(
  format: DocumentFormat,
  bytes: Uint8Array,
  timeoutMs: number,
): Promise<Extraction> {
  return new Promise((resolve, reject) => {
    const input: WorkerInput = { format, bytes };
    const worker = new Worker(new URL('./worker.ts', import.meta.url), {
      workerData: input,
      ...WORKER_OPTIONS,
    });
    const settle = (finish: () => void) => {
      clearTimeout(timer);
      worker.removeAllListeners();
      worker.on('error', () => {});
      void worker.terminate();
      finish();
    };
    const fail = (code: string, message: string) =>
      settle(() => reject(new RejectedFile(code, message)));

    const timer = setTimeout(
      () => fail('extraction_timeout', 'This file took too long to read and was stopped.'),
      timeoutMs,
    );
    worker.once('message', (output: WorkerOutput) => {
      if (output.ok) settle(() => resolve(output.extraction));
      else fail(output.code, output.message);
    });
    worker.once('error', () => fail('unreadable', 'This file could not be read.'));
    worker.once('exit', () => fail('unreadable', 'This file could not be read.'));
  });
}
