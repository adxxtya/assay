import { createRequire } from 'node:module';
import path from 'node:path';
import { createWorker } from 'tesseract.js';
import { RejectedFile } from '../errors.ts';
import { type Extraction, toSegments } from './types.ts';

/** Language data ships as a package, so OCR never downloads anything. */
const languageData = path.join(
  path.dirname(createRequire(import.meta.url).resolve('@tesseract.js-data/eng/package.json')),
  '4.0.0_best_int',
);

const UNREADABLE_BELOW = 45;
const DOUBTFUL_BELOW = 80;

export async function extractImage(bytes: Uint8Array): Promise<Extraction> {
  const worker = await createWorker('eng', 1, {
    langPath: languageData,
    gzip: true,
    cacheMethod: 'none',
    // Without a handler the library rethrows outside any promise and ends the process.
    errorHandler: () => {},
  });
  try {
    const { data } = await worker.recognize(Buffer.from(bytes)).catch(() => {
      throw new RejectedFile('unreadable_image', 'This image is damaged and could not be read.');
    });
    const segments = toSegments(
      data.text
        .split('\n')
        // A stamp or a speck of dust can come back as a stray mark on a line of its own.
        .filter((text) => /[\p{L}\p{N}]/u.test(text))
        .map((text, index) => ({ page: 1, line: index + 1, text })),
    );
    const confidence = Math.round(data.confidence);
    if (segments.length === 0 || confidence < UNREADABLE_BELOW) {
      throw new RejectedFile(
        'illegible_image',
        'No legible text was found in this image. Try a sharper or straighter scan.',
      );
    }
    return {
      segments,
      pageCount: 1,
      ocrConfidence: confidence,
      notices:
        confidence < DOUBTFUL_BELOW
          ? [
              {
                code: 'low_ocr_confidence',
                message: `OCR is only ${confidence}% confident about this image. Check quotes against the original.`,
                segment: null,
              },
            ]
          : [],
    };
  } finally {
    await worker.terminate();
  }
}
