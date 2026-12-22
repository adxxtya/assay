import type { Segment } from '@assay/shared';

/** Lines repeated at the start of a part, so a sentence cut in two is still whole once. */
const OVERLAP = 3;
export const MAX_CHUNKS = 40;

/** Splits a long document between lines, never inside one. */
export function chunkSegments(segments: Segment[], maxCharacters: number): Segment[][] {
  const chunks: Segment[][] = [];
  let current: Segment[] = [];
  let size = 0;
  let fresh = 0;
  for (const segment of segments) {
    if (fresh > 0 && size + segment.text.length > maxCharacters) {
      chunks.push(current);
      current = current.slice(-OVERLAP).filter((line) => line.text.length < maxCharacters / 10);
      size = current.reduce((total, line) => total + line.text.length, 0);
      fresh = 0;
    }
    current.push(segment);
    size += segment.text.length;
    fresh += 1;
  }
  return fresh > 0 ? [...chunks, current] : chunks;
}
