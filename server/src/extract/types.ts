import type { Notice, Segment } from '@assay/shared';

export interface Extraction {
  segments: Segment[];
  pageCount: number | null;
  ocrConfidence: number | null;
  notices: Notice[];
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
