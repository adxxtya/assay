import { getDocumentProxy } from 'unpdf';
import { RejectedFile } from '../errors.ts';
import { assertReasonableOutput, type Extraction, toSegments } from './types.ts';

const MAX_PAGES = 200;

interface TextRun {
  text: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

export async function extractPdf(bytes: Uint8Array): Promise<Extraction> {
  const pdf = await openPdf(bytes);
  const notices: Extraction['notices'] = [];
  if (pdf.numPages > MAX_PAGES) {
    notices.push({
      code: 'pages_skipped',
      message: `Only the first ${MAX_PAGES} of ${pdf.numPages} pages were read.`,
      segment: null,
    });
  }

  const lines: { page: number; line: number; text: string }[] = [];
  const emptyPages: number[] = [];
  let characters = 0;
  for (let page = 1; page <= Math.min(pdf.numPages, MAX_PAGES); page++) {
    const content = await (await pdf.getPage(page)).getTextContent();
    const runs = content.items.flatMap((item): TextRun[] =>
      'str' in item && item.str.trim() !== ''
        ? [
            {
              text: item.str,
              x: item.transform[4],
              y: item.transform[5],
              width: item.width,
              height: item.height || 10,
            },
          ]
        : [],
    );
    if (runs.length === 0) emptyPages.push(page);
    layoutLines(runs).forEach((text, index) => {
      characters += text.length;
      assertReasonableOutput(characters);
      lines.push({ page, line: index + 1, text });
    });
  }

  const segments = toSegments(lines);
  if (segments.length === 0) {
    throw new RejectedFile(
      'no_text_layer',
      'This PDF has no text in it, so it is probably a scan. Upload the page as a PNG or JPG to have it read by OCR.',
    );
  }
  if (emptyPages.length > 0) {
    notices.push({
      code: 'pages_without_text',
      message: `No text found on page ${emptyPages.join(', ')}. Anything there is a picture and was not read.`,
      segment: null,
    });
  }
  return { segments, pageCount: pdf.numPages, ocrConfidence: null, notices };
}

async function openPdf(bytes: Uint8Array) {
  try {
    // PDF.js takes ownership of the buffer it is given, so it gets a copy.
    return await getDocumentProxy(bytes.slice(), { verbosity: 0 });
  } catch (error) {
    if (error instanceof Error && error.name === 'PasswordException') {
      throw new RejectedFile(
        'password_protected',
        'This PDF is password protected. Upload an unlocked copy.',
      );
    }
    throw new RejectedFile('unreadable_pdf', 'This PDF is damaged and could not be opened.');
  }
}

/** Rebuilds visual lines, keeping wide gaps so table columns stay apart. */
export function layoutLines(runs: TextRun[]): string[] {
  const rows: TextRun[][] = [];
  for (const run of runs.toSorted((a, b) => b.y - a.y || a.x - b.x)) {
    const row = rows.at(-1);
    const anchor = row?.[0];
    if (row && anchor && Math.abs(anchor.y - run.y) <= anchor.height * 0.4) row.push(run);
    else rows.push([run]);
  }
  return rows.map((row) => {
    let end = Number.NEGATIVE_INFINITY;
    let line = '';
    for (const run of row.toSorted((a, b) => a.x - b.x)) {
      const gap = run.x - end;
      if (line !== '') line += gap > run.height * 1.2 ? '    ' : gap > run.height * 0.12 ? ' ' : '';
      line += run.text;
      end = run.x + run.width;
    }
    return line;
  });
}
