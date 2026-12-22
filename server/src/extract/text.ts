import type { Notice } from '@assay/shared';
import { hasUtf16Mark } from '../intake/validate.ts';
import { assertReasonableOutput, type Extraction, toSegments } from './types.ts';

export function decodeText(bytes: Uint8Array): { text: string; notices: Notice[] } {
  if (hasUtf16Mark(bytes)) {
    const encoding = bytes[0] === 0xff ? 'utf-16le' : 'utf-16be';
    return { text: new TextDecoder(encoding).decode(bytes), notices: [] };
  }
  try {
    return { text: new TextDecoder('utf-8', { fatal: true }).decode(bytes), notices: [] };
  } catch {
    return {
      text: new TextDecoder('windows-1252').decode(bytes),
      notices: [
        {
          code: 'encoding_guessed',
          message: 'Not valid UTF-8, so it was read as Windows-1252. Check accented characters.',
          segment: null,
        },
      ],
    };
  }
}

export function extractText(bytes: Uint8Array): Extraction {
  const { text, notices } = decodeText(bytes);
  assertReasonableOutput(text.length);
  const lines = text.split(/\r\n|\r|\n/);
  return {
    segments: toSegments(lines.map((line, index) => ({ page: null, line: index + 1, text: line }))),
    pageCount: null,
    ocrConfidence: null,
    notices,
  };
}
