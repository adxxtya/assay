import type { Notice, Segment } from '@assay/shared';
import { RejectedFile } from '../errors.ts';

export interface Extraction {
  segments: Segment[];
  pageCount: number | null;
  ocrConfidence: number | null;
  notices: Notice[];
}

/** Small files can expand enormously, so what comes out is capped as well as what goes in. */
export const MAX_CHARACTERS = 2_000_000;

export function assertReasonableOutput(characters: number): void {
  if (characters > MAX_CHARACTERS) {
    throw new RejectedFile(
      'too_much_text',
      'This file holds more than 2 million characters of text. Split it into smaller files.',
    );
  }
}

/** Numbers segments and drops blank lines while keeping their original line numbers. */
export function toSegments(
  lines: { page: number | null; line: number; text: string }[],
): Segment[] {
  return lines
    .map((line) => ({ ...line, text: line.text.trimEnd() }))
    .filter((line) => line.text.trim() !== '')
    .map((line, ordinal) => ({ ordinal, ...line }));
}
