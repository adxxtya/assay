import { parse } from 'csv-parse/sync';
import { RejectedFile } from '../errors.ts';
import { decodeText } from './text.ts';
import { assertReasonableOutput, type Extraction, toSegments } from './types.ts';

/** Between cells in the readable form of a row. */
export const CELL_SEPARATOR = ' | ';
const MAX_HEADING = 120;

/** One per file, from the heading row. Accepting several would split a cell holding "a; b". */
function delimiterOf(text: string): string {
  const [heading = ''] = text
    .trimStart()
    .replace(/"[^"]*"/g, '')
    .split(/[\r\n]/, 1);
  const count = (mark: string) => heading.split(mark).length;
  return [',', ';', '\t'].reduce((best, mark) => (count(mark) > count(best) ? mark : best));
}

/**
 * Each row becomes one segment that repeats its column headings, so a row
 * still makes sense when it is read, sent to a model or quoted on its own.
 */
export function extractCsv(bytes: Uint8Array): Extraction {
  const { text, notices } = decodeText(bytes);
  let rows: { record: string[]; info: { lines: number } }[];
  try {
    // The parser counts a CRLF inside quotes as two lines, which would shift citations.
    rows = parse(text.replace(/\r\n?/g, '\n'), {
      bom: true,
      delimiter: delimiterOf(text),
      info: true,
      relax_column_count: true,
      skip_empty_lines: true,
      trim: true,
      max_record_size: 100_000,
    }) as unknown as typeof rows;
  } catch {
    throw new RejectedFile(
      'malformed_csv',
      'This CSV could not be parsed. An unclosed quotation mark is the usual cause.',
    );
  }
  const [header, ...body] = rows;
  if (!header) throw new RejectedFile('no_content', 'This CSV has no rows.');

  const headings = header.record.map(
    (cell, index) => cell.slice(0, MAX_HEADING) || `Column ${index + 1}`,
  );
  let characters = 0;
  const lines = body.map((row) => {
    const text = row.record
      .map(
        (cell, index) =>
          `${headings[index] ?? `Column ${index + 1}`}: ${cell.replace(/\s+/g, ' ')}`,
      )
      .join(CELL_SEPARATOR);
    // Checked as it grows: headings repeat on every row, so output outruns input.
    characters += text.length;
    assertReasonableOutput(characters);
    return { page: null, line: row.info.lines, text };
  });
  const heading = { page: null, line: header.info.lines, text: headings.join(CELL_SEPARATOR) };
  return {
    segments: toSegments([heading, ...lines]),
    pageCount: null,
    ocrConfidence: null,
    notices,
  };
}
