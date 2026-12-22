import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, test } from 'vitest';
import { extract } from '../src/extract/index.ts';
import { layoutLines } from '../src/extract/pdf.ts';
import { imageSize, safeFileName, validateFile } from '../src/intake/validate.ts';
import { chunkSegments } from '../src/pipeline/chunk.ts';
import { segmentsOf } from './helpers.ts';

const samples = path.resolve(import.meta.dirname, '../../samples');
const bytesOf = (text: string) => new TextEncoder().encode(text);
const readSample = (name: string) => new Uint8Array(readFileSync(path.join(samples, name)));
const linesOf = async (name: string) => {
  const bytes = readSample(name);
  const { segments } = await extract(validateFile(name, bytes), bytes, 30_000);
  return segments.map((segment) => segment.text);
};

describe('the file has to be what its name says', () => {
  test.each([
    ['program.exe', 'MZ', 'unsupported_type'],
    ['noextension', 'text', 'unsupported_type'],
    ['fake.pdf', 'MZ not a pdf', 'content_mismatch'],
    ['fake.png', '%PDF-1.7', 'content_mismatch'],
    ['binary.txt', 'abc\0def', 'content_mismatch'],
    ['empty.csv', '', 'empty_file'],
  ])('%s is refused', (name, content, code) => {
    expect(() => validateFile(name, bytesOf(content))).toThrow(expect.objectContaining({ code }));
  });

  test('an image that would decode to gigabytes is refused from its header', () => {
    const png = readSample('onboarding/trade-licence.png').slice();
    new DataView(png.buffer).setUint32(16, 60_000);
    new DataView(png.buffer).setUint32(20, 60_000);
    expect(() => validateFile('bomb.png', png)).toThrow(
      expect.objectContaining({ code: 'image_too_large' }),
    );
  });

  test('an irregular JPEG header is refused, not guessed at', () => {
    const jpeg = (...body: number[]) => new Uint8Array([0xff, 0xd8, ...body, ...Array(20).fill(0)]);
    expect(imageSize(jpeg(0xff, 0xc0, 0, 17, 8, 0, 100, 0, 200))).toEqual({
      width: 200,
      height: 100,
    });
    expect(imageSize(jpeg(0xff, 0xe0, 0, 0))).toBeNull();
    expect(imageSize(jpeg(0xff, 0xd9, 0xff, 0xc0, 0, 17, 8, 0, 1, 0, 1))).toBeNull();
  });

  test.each([
    ['../../etc/passwd.txt', 'passwd.txt'],
    ['C:\\Users\\me\\form.pdf', 'form.pdf'],
    ['invoice\u202Efdp.txt', 'invoicefdp.txt'],
    ['\u0000\u0007', 'untitled'],
  ])('the name %j is stored as %j', (name, expected) => {
    expect(safeFileName(name)).toBe(expected);
  });
});

describe('extraction', () => {
  test('PDF tables keep their columns apart', async () => {
    expect(await linesOf('companies/alder-freight.pdf')).toContain(
      'Revenue    18,400,000    17,250,000',
    );
  });

  test('a scanned licence is read by OCR, offline', async () => {
    expect(await linesOf('onboarding/trade-licence.png')).toContain(
      'Licence number: TL-2024-08817',
    );
  });

  test('CSV rows carry their headings and their true line numbers', async () => {
    const csv = bytesOf('Item,FY2025\r\n"Multi\r\nline",1\r\nRevenue,"4,850,000"\r\n');
    const { segments } = await extract('csv', csv, 10_000);
    expect(segments.map((segment) => [segment.line, segment.text])).toEqual([
      [1, 'Item | FY2025'],
      [3, 'Item: Multi line | FY2025: 1'],
      [4, 'Item: Revenue | FY2025: 4,850,000'],
    ]);
  });

  test('text that is not UTF-8 is read, with a warning', async () => {
    const { segments, notices } = await extract('text', new Uint8Array([0x80, 0x35, 0x30]), 10_000);
    expect(segments[0]?.text).toBe('€50');
    expect(notices[0]?.code).toBe('encoding_guessed');
  });

  test('a small CSV cannot expand into an enormous one', async () => {
    const wide = `${'h'.repeat(119)},`.repeat(300);
    const csv = bytesOf(`${wide}\n${`${'1,'.repeat(300)}\n`.repeat(200)}`);
    await expect(extract('csv', csv, 20_000)).rejects.toMatchObject({ code: 'too_much_text' });
  });

  test.each([
    ['awkward/damaged.pdf', 'unreadable_pdf'],
    ['awkward/scan-without-text.pdf', 'no_text_layer'],
    ['awkward/unclosed-quote.csv', 'malformed_csv'],
  ])('%s is refused with a reason', async (name, code) => {
    await expect(linesOf(name)).rejects.toMatchObject({ code });
  });

  test('a parser that runs past its deadline is stopped', async () => {
    const bytes = readSample('onboarding/trade-licence.png');
    await expect(extract('image', bytes, 1)).rejects.toMatchObject({ code: 'extraction_timeout' });
  });

  test('runs on one visual line are joined left to right', () => {
    const run = (text: string, x: number, y: number) => ({
      text,
      x,
      y,
      width: text.length * 5,
      height: 10,
    });
    expect(
      layoutLines([run('World', 32, 100.5), run('Hello', 0, 100), run('Below', 0, 80)]),
    ).toEqual(['Hello World', 'Below']);
  });
});

describe('long documents', () => {
  const lines = segmentsOf(
    ...Array.from({ length: 500 }, (_, index) => `Line ${index} ${'x'.repeat(index % 90)}`),
  );

  test('are split between lines, with nothing lost and every part within budget', () => {
    const chunks = chunkSegments(lines, 1_000);
    const covered = new Set(chunks.flat().map((segment) => segment.ordinal));
    expect(covered.size).toBe(lines.length);
    for (const chunk of chunks) {
      expect(chunk.reduce((total, segment) => total + segment.text.length, 0)).toBeLessThanOrEqual(
        1_000,
      );
    }
  });

  test('repeat a few lines so a sentence on the boundary survives', () => {
    const [first, second] = chunkSegments(lines, 1_000);
    expect(second?.[0]?.ordinal).toBeLessThan(first?.at(-1)?.ordinal ?? 0);
  });

  test('a file that is one enormous line is cut at sentences, and keeps its line number', async () => {
    const sentence = 'The borrower shall deliver its accounts within 90 days. ';
    const text = sentence.repeat(200).trim();
    const { segments } = await extract('text', bytesOf(text), 30_000);
    expect(segments.map((segment) => segment.text).join(' ')).toBe(text);
    for (const segment of segments) {
      expect(segment.line).toBe(1);
      expect(segment.text.length).toBeLessThanOrEqual(1_000);
      expect(segment.text).toMatch(/^The borrower .*days\.$/);
    }
  });

  test('a very wide table row is cut between cells', async () => {
    const headings = Array.from({ length: 200 }, (_, index) => `Heading ${index}`);
    const csv = `${headings.join(',')}\n${headings.map((_, index) => index).join(',')}`;
    const { segments } = await extract('csv', bytesOf(csv), 30_000);
    const row = segments.filter((segment) => segment.line === 2);
    expect(row.length).toBeGreaterThan(1);
    expect(row.flatMap((segment) => segment.text.split(' | '))).toEqual(
      headings.map((heading, index) => `${heading}: ${index}`),
    );
  });

  test('a single line over the budget still goes through', () => {
    const chunks = chunkSegments(segmentsOf('x'.repeat(5_000), 'short'), 1_000);
    expect(chunks.map((chunk) => chunk.map((segment) => segment.ordinal))).toEqual([[0], [1]]);
  });
});
