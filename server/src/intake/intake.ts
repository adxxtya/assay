import { createHash, randomUUID } from 'node:crypto';
import type { Notice, Segment, UploadResponse } from '@assay/shared';
import type { DocumentStore } from '../db/documents.ts';
import { RejectedFile } from '../errors.ts';
import { extract } from '../extract/index.ts';
import { classifyKind } from '../facts/catalogue.ts';
import { safeFileName, validateFile } from './validate.ts';

export interface IncomingFile {
  name: string;
  bytes: Uint8Array;
}

/** Takes each file on its own merits: one bad file never costs the others. */
export async function intake(
  files: IncomingFile[],
  documents: DocumentStore,
  timeoutMs: number,
): Promise<UploadResponse> {
  const prepared = await Promise.all(
    files.map(async (file) => {
      const name = safeFileName(file.name);
      try {
        const format = validateFile(name, file.bytes);
        const sha256 = createHash('sha256').update(file.bytes).digest('hex');
        if (documents.findByHash(sha256)) return { name, sha256, read: null };
        const extraction = await extract(format, file.bytes, timeoutMs);
        return { name, sha256, read: { format, extraction, size: file.bytes.length } };
      } catch (error) {
        if (error instanceof RejectedFile) return { name, rejection: error };
        throw error;
      }
    }),
  );

  const response: UploadResponse = { accepted: [], duplicates: [], rejected: [] };
  // Stored one at a time and in order, so letters follow the order of upload.
  for (const file of prepared) {
    if ('rejection' in file) {
      response.rejected.push({
        name: file.name,
        code: file.rejection.code,
        message: file.rejection.message,
      });
      continue;
    }
    const existing = documents.findByHash(file.sha256);
    if (existing) {
      if (!response.accepted.some((document) => document.id === existing.id)) {
        response.duplicates.push(existing);
      }
      continue;
    }
    if (!file.read) continue;
    const { format, size, extraction } = file.read;
    const { segments, pageCount, ocrConfidence, notices } = extraction;
    documents.add({
      id: randomUUID(),
      name: file.name,
      format,
      kind: classifyKind(
        file.name,
        segments.slice(0, 200).map((segment) => segment.text),
      ),
      sizeBytes: size,
      sha256: file.sha256,
      pageCount,
      ocrConfidence,
      notices: [...notices, ...addressedToAi(segments)],
      createdAt: new Date().toISOString(),
      segments,
    });
    const stored = documents.findByHash(file.sha256);
    if (stored) response.accepted.push(stored);
  }
  return response;
}

const ADDRESSED_TO_AI =
  /\b(ignore|disregard|forget)\b.{0,40}\b(instructions?|prompts?|rules)\b|\bsystem prompt\b|\byou are (now )?an? (ai|assistant|language model)\b|\bas an ai\b/i;

/**
 * Tells the reader about text written to steer a model. This is a courtesy, not
 * the defence: such text is harmless because claims are checked against the
 * page and agreement is decided in code.
 */
export function addressedToAi(segments: Segment[]): Notice[] {
  const hit = segments.find((segment) => ADDRESSED_TO_AI.test(segment.text));
  return hit
    ? [
        {
          code: 'addressed_to_ai',
          message:
            'Contains text that tries to instruct an AI. It was read as content and not followed.',
          segment: hit.ordinal,
        },
      ]
    : [];
}
