import { parentPort, workerData } from 'node:worker_threads';
import type { DocumentFormat } from '@assay/shared';
import { RejectedFile } from '../errors.ts';
import { extractCsv } from './csv.ts';
import { extractImage } from './image.ts';
import { extractPdf } from './pdf.ts';
import { extractText } from './text.ts';
import type { Extraction } from './types.ts';

export interface WorkerInput {
  format: DocumentFormat;
  bytes: Uint8Array;
}

export type WorkerOutput =
  | { ok: true; extraction: Extraction }
  | { ok: false; code: string; message: string };

const extractors: Record<
  DocumentFormat,
  (bytes: Uint8Array) => Extraction | Promise<Extraction>
> = { pdf: extractPdf, text: extractText, csv: extractCsv, image: extractImage };

async function run({ format, bytes }: WorkerInput): Promise<WorkerOutput> {
  try {
    return { ok: true, extraction: await extractors[format](bytes) };
  } catch (error) {
    return error instanceof RejectedFile
      ? { ok: false, code: error.code, message: error.message }
      : { ok: false, code: 'unreadable', message: 'This file could not be read.' };
  }
}

parentPort?.postMessage(await run(workerData as WorkerInput));
