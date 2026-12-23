import type { Analysis } from '@assay/shared';

export interface Mark {
  start: number;
  end: number;
  conflict: boolean;
}

export type Marks = Map<number, Mark[]>;

export const conflictsOf = (analysis: Analysis) =>
  analysis.comparison.filter((row) => row.verdict === 'conflict');

/** Every place in one document that this analysis quotes. */
export function marksOf(analysis: Analysis, documentId: string): Marks {
  const disputed = new Set(
    conflictsOf(analysis).flatMap((row) => row.cells.flatMap((cell) => cell.factIds)),
  );
  const marks = analysis.facts
    .filter((fact) => fact.citation.documentId === documentId)
    .flatMap((fact) =>
      fact.citation.spans.map((span) => ({ ...span, conflict: disputed.has(fact.id) })),
    );
  return Map.groupBy(marks, (mark) => mark.ordinal);
}

/** Cuts a line where marks begin and end. A conflict shows over an ordinary quote. */
export function paint(
  text: string,
  marks: Mark[],
): { at: number; text: string; tone: 'quoted' | 'conflict' | null }[] {
  const cuts = [
    ...new Set([0, text.length, ...marks.flatMap(({ start, end }) => [start, end])]),
  ].sort((a, b) => a - b);
  return cuts.slice(0, -1).map((start, index) => {
    const over = marks.filter((mark) => mark.start <= start && mark.end > start);
    const tone = over.some((mark) => mark.conflict) ? 'conflict' : over.length ? 'quoted' : null;
    return { at: start, text: text.slice(start, cuts[index + 1]), tone };
  });
}
