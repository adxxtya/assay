import type { CheckResult, Citation, Segment, ValueType } from '@assay/shared';
import { fieldById, fieldByName } from './catalogue.ts';
import { normalise, parseAmount } from './normalise.ts';

/** What a provider says it found. Untrusted until every check here passes. */
export interface Claim {
  field: string;
  label: string | null;
  type: ValueType;
  value: string;
  period: string | null;
  entity: string | null;
  segment: number;
  quote: string;
}

/** How many lines a single quote may run across. */
const MAX_QUOTE_SEGMENTS = 6;

/**
 * Checks a claim against the text of the one document it was read from. Code
 * decides, not the model, and the citation is rebuilt from the document so the
 * highlighted words are always the document's own.
 */
export function verify(
  claim: Claim,
  documentId: string,
  segments: Segment[],
): { checks: CheckResult[]; citation: Citation | null } {
  const index = segments.findIndex((segment) => segment.ordinal === claim.segment);
  const source = index >= 0;
  const location = source
    ? locateQuote(claim.quote, segments.slice(index, index + MAX_QUOTE_SEGMENTS))
    : null;
  const quote = squash(claim.quote);
  const documentText = () => squash(segments.map((segment) => segment.text).join(' '));

  const checks: CheckResult[] = [
    result(
      'source_exists',
      source,
      'The cited line exists.',
      `Line ${claim.segment} is not in this document.`,
    ),
    result(
      'quote_verbatim',
      location !== null,
      'The quote is in the document word for word.',
      'These words are not at the cited place in the document.',
    ),
    result(
      'value_in_quote',
      contains(quote, claim.value) && isWholeFigure(claim, quote),
      'The value is inside the quote.',
      'The value is not what the quoted words say.',
    ),
    labelCheck(claim, quote),
    result(
      'period_in_source',
      claim.period === null || contains(documentText(), claim.period),
      claim.period === null ? 'No period was claimed.' : 'The period is in the document.',
      `"${claim.period}" is not in the document.`,
    ),
    result(
      'entity_in_source',
      claim.entity === null || contains(documentText(), claim.entity),
      claim.entity === null
        ? 'No separate company was claimed.'
        : 'The company is named in the document.',
      `"${claim.entity}" is not named in the document.`,
    ),
    result(
      'type_valid',
      normalise(claim.type, claim.value) !== null,
      `The value is a valid ${claim.type}.`,
      `The value is not a valid ${claim.type}.`,
    ),
  ];
  const passed = checks.every((check) => check.passed);
  return { checks, citation: passed && location ? { documentId, ...location } : null };
}

const result = (id: CheckResult['id'], passed: boolean, yes: string, no: string): CheckResult => ({
  id,
  passed,
  detail: passed ? yes : no,
});

/** The label has to be quoted, and has to mean the field it is offered for. */
function labelCheck(claim: Claim, quote: string): CheckResult {
  if (claim.label === null) {
    return result('label_in_quote', true, 'No label was claimed; the field was inferred.', '');
  }
  const meaning = fieldByName(claim.label);
  if (meaning && fieldById(claim.field) && meaning.id !== claim.field) {
    return result(
      'label_in_quote',
      false,
      '',
      `"${claim.label}" is not a name for ${fieldById(claim.field)?.label.toLowerCase()}.`,
    );
  }
  return result(
    'label_in_quote',
    contains(quote, claim.label),
    'The quote names the field.',
    `The quote does not say "${claim.label}".`,
  );
}

/**
 * "4.6" is inside "4.6 million", and "420,000" is inside "(420,000)", but
 * neither is the figure. The sign and scale around the value must not change it.
 */
function isWholeFigure(claim: Claim, quote: string): boolean {
  if (claim.type !== 'money' && claim.type !== 'number') return true;
  const claimed = parseAmount(claim.value)?.amount;
  const target = squash(claim.value);
  for (let at = quote.indexOf(target); at >= 0; at = quote.indexOf(target, at + 1)) {
    const before = /[-−(]\s*(?:[a-z]{3}|[€£$₹])?\s*$/.exec(quote.slice(0, at))?.[0] ?? '';
    const after =
      /^\s*(?:thousand|million|billion|mn|bn|[kmb])\b/.exec(quote.slice(at + target.length))?.[0] ??
      '';
    if (parseAmount(before + target + after)?.amount === claimed) return true;
  }
  return false;
}

const squash = (text: string) => fold(text.replace(/\s+/g, ' ').trim());

/** Lower case, except where that changes the length and would shift every offset. */
const fold = (text: string) =>
  text.replace(/./gsu, (character) => {
    const lower = character.toLowerCase();
    return lower.length === character.length ? lower : character;
  });

/** Whole-token containment, so "12" is not found inside "2012" or "1,200". */
function contains(haystack: string, needle: string): boolean {
  const target = squash(needle);
  if (target === '') return false;
  for (let at = haystack.indexOf(target); at >= 0; at = haystack.indexOf(target, at + 1)) {
    if (isBoundary(haystack, at) && isBoundary(haystack, at + target.length)) return true;
  }
  return false;
}

function isBoundary(text: string, at: number): boolean {
  const before = text[at - 1] ?? ' ';
  const after = text[at] ?? ' ';
  if (/[\p{L}\p{N}]/u.test(before) && /[\p{L}\p{N}]/u.test(after)) return false;
  // Between digits, a comma or point is part of the number.
  const around = text.slice(Math.max(0, at - 2), at + 2);
  return !/^\d[.,]\d/.test(around) && !/\d[.,]\d$/.test(around);
}

/** Finds the quote ignoring case and spacing, then maps it back to exact offsets. */
export function locateQuote(quote: string, window: Segment[]): Omit<Citation, 'documentId'> | null {
  const target = squash(quote);
  const first = window[0];
  if (target === '' || !first) return null;

  let text = '';
  const origin: { segment: Segment; offset: number }[] = [];
  for (const segment of window) {
    if (text !== '' && !text.endsWith(' ')) {
      text += ' ';
      origin.push({ segment, offset: 0 });
    }
    for (let offset = 0; offset < segment.text.length; offset++) {
      const character = segment.text[offset] ?? '';
      if (/\s/.test(character)) {
        if (text === '' || text.endsWith(' ')) continue;
        text += ' ';
      } else {
        text += character;
      }
      origin.push({ segment, offset });
    }
  }

  const at = fold(text).indexOf(target);
  const start = origin[at];
  const end = origin[at + target.length - 1];
  // The quote has to begin on the line that was cited.
  if (at < 0 || !start || !end || start.segment !== first) return null;

  const touched = window.filter(
    (segment) => segment.ordinal >= start.segment.ordinal && segment.ordinal <= end.segment.ordinal,
  );
  const spans = touched.map((segment) => ({
    ordinal: segment.ordinal,
    start: segment === start.segment ? start.offset : 0,
    end: segment === end.segment ? end.offset + 1 : segment.text.length,
  }));
  return {
    segmentStart: start.segment.ordinal,
    segmentEnd: end.segment.ordinal,
    quote: touched
      .map((segment, index) => segment.text.slice(spans[index]?.start, spans[index]?.end).trim())
      .join(' '),
    spans,
    locator: locator(start.segment, end.segment),
  };
}

export function locator(start: Segment, end: Segment = start): string {
  const lines = start.line === end.line ? `line ${start.line}` : `lines ${start.line}–${end.line}`;
  return start.page === null ? lines : `page ${start.page}, ${lines}`;
}
