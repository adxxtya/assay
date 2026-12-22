import path from 'node:path';
import { type ACCEPTED_EXTENSIONS, type DocumentFormat, LIMITS } from '@assay/shared';
import { RejectedFile } from '../errors.ts';

const FORMAT_BY_EXTENSION: Record<(typeof ACCEPTED_EXTENSIONS)[number], DocumentFormat> = {
  pdf: 'pdf',
  txt: 'text',
  md: 'text',
  csv: 'csv',
  png: 'image',
  jpg: 'image',
  jpeg: 'image',
};

const MAX_IMAGE_PIXELS = 40_000_000;

/** Keeps the name readable but strips paths, control and bidi-override characters. */
export function safeFileName(original: string): string {
  const base = path.basename(original.replaceAll('\\', '/'));
  const cleaned = base
    .normalize('NFC')
    .replace(/[\p{Cc}\p{Cf}<>:"|?*]/gu, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (cleaned.length <= 120) return cleaned || 'untitled';
  const extension = path.extname(cleaned);
  return cleaned.slice(0, 120 - extension.length) + extension;
}

/**
 * Decides the format from the extension, then makes the bytes prove it. The
 * MIME type sent by the browser is never consulted: the sender controls it.
 */
export function validateFile(name: string, bytes: Uint8Array): DocumentFormat {
  if (bytes.length === 0) throw new RejectedFile('empty_file', 'This file is empty.');
  if (bytes.length > LIMITS.maxFileBytes) {
    throw new RejectedFile('too_large', 'This file is over the 10 MB limit.');
  }
  const extension = path.extname(name).slice(1).toLowerCase();
  const format = FORMAT_BY_EXTENSION[extension as keyof typeof FORMAT_BY_EXTENSION];
  if (!format) {
    throw new RejectedFile(
      'unsupported_type',
      `${extension ? `.${extension} files are` : 'Files without an extension are'} not supported. Use PDF, TXT, MD, CSV, PNG or JPG.`,
    );
  }
  if (!contentMatches(format, bytes)) {
    throw new RejectedFile(
      'content_mismatch',
      `The name ends in .${extension}, but the contents are something else.`,
    );
  }
  if (format === 'image') assertReasonableImage(bytes);
  return format;
}

function contentMatches(format: DocumentFormat, bytes: Uint8Array): boolean {
  switch (format) {
    case 'pdf':
      // The spec allows leading junk, and real scanners produce it.
      return Buffer.from(bytes.subarray(0, 1024)).includes('%PDF-');
    case 'image':
      return isPng(bytes) || isJpeg(bytes);
    case 'text':
    case 'csv':
      return hasUtf16Mark(bytes) || !bytes.subarray(0, 8192).includes(0);
  }
}

const isPng = (b: Uint8Array) =>
  Buffer.from(b.subarray(0, 8)).equals(Buffer.from('89504e470d0a1a0a', 'hex'));
const isJpeg = (b: Uint8Array) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;
export const hasUtf16Mark = (b: Uint8Array) =>
  (b[0] === 0xff && b[1] === 0xfe) || (b[0] === 0xfe && b[1] === 0xff);

/** A few kilobytes can decode to gigabytes, so size is read before decoding. */
function assertReasonableImage(bytes: Uint8Array): void {
  const size = imageSize(bytes);
  if (!size || size.width === 0 || size.height === 0) {
    throw new RejectedFile('unreadable_image', 'This image is damaged and could not be read.');
  }
  if (size.width * size.height > MAX_IMAGE_PIXELS) {
    throw new RejectedFile('image_too_large', 'This image is over 40 megapixels. Resize it first.');
  }
}

export function imageSize(bytes: Uint8Array): { width: number; height: number } | null {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (isPng(bytes)) {
    const startsWithHeader =
      bytes.length >= 24 && view.getUint32(8) === 13 && view.getUint32(12) === 0x49484452;
    return startsWithHeader ? { width: view.getUint32(16), height: view.getUint32(20) } : null;
  }
  // Anything irregular returns null and is refused, so a decoder can never
  // find a larger size than the one measured here.
  let offset = 2;
  while (offset + 9 < bytes.length) {
    if (bytes[offset] !== 0xff) return null;
    const marker = bytes[offset + 1] ?? 0;
    if (marker === 0xff) {
      offset += 1;
      continue;
    }
    if (marker < 0xc0 || (marker >= 0xd0 && marker <= 0xda)) return null;
    const isFrame = marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker);
    if (isFrame) {
      return { height: view.getUint16(offset + 5), width: view.getUint16(offset + 7) };
    }
    const length = view.getUint16(offset + 2);
    if (length < 2) return null;
    offset += 2 + length;
  }
  return null;
}
