import { parse } from 'csv-parse/sync';
import { RejectedFile } from '../errors.ts';
import { decodeText } from './text.ts';
import { type Extraction, toSegments } from './types.ts';

/** Between cells in the readable form of a row. */
export const CELL_SEPARATOR = ' | ';

/**
 * Each row becomes one segment that repeats its column headings, so a row
 * still makes sense when it is read, sent to a model or quoted on its own.
 */
export function extractCsv(bytes: Uint8Array): Extraction {
  const { text, notices } = decodeText(bytes);
  let rows: { record: string[]; info: { lines: number } }[];
  try {
    rows = parse(text, {
      bom: true,
      delimiter: [',', ';', '\t'],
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

  const headings = header.record.map((cell, index) => cell || `Column ${index + 1}`);
  const lines = body.map((row) => ({
    page: null,
    line: row.info.lines,
    text: row.record
      .map((cell, index) => `${headings[index] ?? `Column ${index + 1}`}: ${cell.replace(/\s+/g, ' ')}`)
      .join(CELL_SEPARATOR),
  }));
  const heading = { page: null, line: header.info.lines, text: headings.join(CELL_SEPARATOR) };
  return {
    segments: toSegments([heading, ...lines]),
    pageCount: null,
    ocrConfidence: null,
    notices,
  };
}
