import type { Analysis, Category, ComparisonRow, Fact, Verdict } from '@assay/shared';
import { VERDICTS } from './words.ts';

export interface TableRow {
  key: string;
  label: string;
  period: string | null;
  category: Category;
  verdict: Verdict;
  notes: string[];
  field: string;
  /** One entry per document in the analysis, in order. */
  cells: { documentId: string; facts: Fact[] }[];
}

const RANK: Record<Verdict, number> = { conflict: 3, equivalent: 2, match: 1, single: 0 };

/**
 * Lays companies side by side. The API judges each company separately; here
 * rows for the same field share a line, keeping the most serious verdict.
 */
export function toTable(analysis: Analysis): TableRow[] {
  const facts = new Map(analysis.facts.map((fact) => [fact.id, fact]));
  const groups = Map.groupBy(analysis.comparison, (row) => `${row.field}|${row.period ?? ''}`);
  return [...groups.entries()].map(([key, rows]) => {
    const [first] = rows as [ComparisonRow, ...ComparisonRow[]];
    const verdict = rows.map((row) => row.verdict).sort((a, b) => RANK[b] - RANK[a])[0] ?? 'single';
    return {
      key,
      label: first.label,
      period: first.period,
      category: first.category,
      field: first.field,
      verdict,
      notes: rows.flatMap((row) => row.note ?? []),
      cells: analysis.documents.map((document) => ({
        documentId: document.id,
        facts: rows
          .flatMap((row) => row.cells)
          .filter((cell) => cell.documentId === document.id)
          .flatMap((cell) => cell.factIds.flatMap((id) => facts.get(id) ?? [])),
      })),
    };
  });
}

/** How a row turned out. Two companies with different revenue neither agree nor conflict. */
export const outcome = (analysis: Analysis, row: TableRow): string =>
  analysis.subjects.length > 1 && row.verdict === 'single' && isShared(row)
    ? 'Different companies'
    : VERDICTS[row.verdict];

/** Stated by more than one document, whether or not they agree. */
export const isShared = (row: TableRow) =>
  row.cells.filter((cell) => cell.facts.length > 0).length > 1;
