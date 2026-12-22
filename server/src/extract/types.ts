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

/**
 * A file can be one enormous line. Splitting it here means every later stage
 * can rely on lines being short enough to send, match and compare.
 */
export const MAX_LINE = 1_000;

function splitLine(text: string): string[] {
  const parts: string[] = [];
  let rest = text;
  while (rest.length > MAX_LINE) {
    const window = rest.slice(0, MAX_LINE);
    // Between table cells if possible, then sentences, then words.
    const at = [' | ', '. ', ' ']
      .map((mark) => window.lastIndexOf(mark) + (mark === '. ' ? 1 : 0))
      .find((position) => position > MAX_LINE / 2);
    parts.push(rest.slice(0, at ?? MAX_LINE));
    rest = rest.slice(at ?? MAX_LINE).replace(/^ (?:\| )?/, '');
  }
  return [...parts, rest];
}

/** Numbers segments and drops blank lines while keeping their original line numbers. */
export function toSegments(
  lines: { page: number | null; line: number; text: string }[],
): Segment[] {
  return lines
    .flatMap((line) => splitLine(line.text).map((text) => ({ ...line, text: text.trimEnd() })))
    .filter((line) => line.text.trim() !== '')
    .map((line, ordinal) => ({ ordinal, ...line }));
}
