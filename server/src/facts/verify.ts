import type { CheckResult, Citation, Segment, ValueType } from '@assay/shared';
import { fieldById, fieldByName } from './catalogue.ts';
import { isNegative, isSignedOrRange, LEADING_SCALE, normalise, startsRange } from './normalise.ts';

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

const NAMED: Record<ValueType, string> = {
  money: 'an amount of money',
  percent: 'a percentage',
  number: 'a number',
  date: 'a date',
  identifier: 'a reference number',
  name: 'a name',
  address: 'an address',
  text: 'text',
};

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
  const place = source
    ? findQuote(claim.quote, segments.slice(index, index + MAX_QUOTE_SEGMENTS))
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
      place !== null,
      'The quote is in the document word for word.',
      'These words are not at the cited place in the document.',
    ),
    result(
      'value_in_quote',
      // Where the quote stops must not change what the value says, so its line is read too.
      place ? statesValue(claim, place) : contains(quote, claim.value),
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
      `The value cannot be read as ${NAMED[claim.type]}.`,
    ),
  ];
  const passed = checks.every((check) => check.passed);
  return { checks, citation: passed && place ? { documentId, ...cite(place) } : null };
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
  if (fieldById(claim.field) && meaning?.id !== claim.field) {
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

/** Where a quote was found, with the lines around it. */
interface Place {
  /** The lines from the cited one on, spacing evened out and lower case. */
  text: string;
  /** Which line and offset each character of `text` came from. */
  origin: { segment: Segment; offset: number }[];
  start: number;
  end: number;
  window: Segment[];
}

/**
 * The value has to be all of what is written there. "4.6" is in "4.6 million",
 * "420,000" in "(420,000)" and "5.75%" in "15.75%", and none of them is the value.
 */
function statesValue(claim: Claim, { text, origin, start, end }: Place): boolean {
  const target = squash(claim.value);
  if (target === '') return false;
  for (let at = text.indexOf(target, start); at >= 0; at = text.indexOf(target, at + 1)) {
    const stop = at + target.length;
    if (stop > end) return false;
    const line = origin[at]?.segment;
    const lineStart = origin.findIndex((from) => from.segment === line);
    const before = text.slice(lineStart, at);
    const after = text.slice(stop);
    const sameLine = origin[stop]?.segment === origin[stop - 1]?.segment;
    if (
      isBoundary(text, at) &&
      isBoundary(text, stop) &&
      !changesMeaning(claim.type, before, after, sameLine)
    ) {
      return true;
    }
  }
  return false;
}

/** Whether the words either side of a value would make it a different one. */
function changesMeaning(
  type: ValueType,
  before: string,
  after: string,
  sameLine: boolean,
): boolean {
  if (type === 'identifier')
    return /[\p{L}\p{N}][-/]$/u.test(before) || /^[-/][\p{L}\p{N}]/u.test(after);
  if (type !== 'percent' && type !== 'money' && type !== 'number') return false;
  // "5" and "7" are both in "5-7 million", and neither is what it says.
  if (isSignedOrRange(before) || (sameLine && startsRange(after))) return true;
  // "(5%)" alone in brackets may be a loss, so it has to be claimed as it is written.
  if (type === 'percent') return /\(\s*$/.test(before) && /^\s*\)/.test(after);
  // A lone "m" on the next line is a list marker; "million" there is the rest of the figure.
  const scale = LEADING_SCALE.exec(after)?.[0].trim();
  return isNegative(before) || (scale !== undefined && (sameLine || scale.length > 2));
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

/** Finds the quote ignoring case and spacing. It has to begin on the first line given. */
function findQuote(quote: string, window: Segment[]): Place | null {
  const target = squash(quote);
  const first = window[0];
  if (target === '' || !first) return null;

  let text = '';
  const origin: Place['origin'] = [];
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
  const folded = fold(text);
  const start = folded.indexOf(target);
  if (start < 0 || origin[start]?.segment !== first) return null;
  return { text: folded, origin, start, end: start + target.length, window };
}

/** Maps a found quote back to exact offsets in the original lines. */
function cite({ origin, start, end, window }: Place): Omit<Citation, 'documentId'> {
  const from = origin[start] as Place['origin'][number];
  const to = origin[end - 1] as Place['origin'][number];
  const touched = window.filter(
    (segment) => segment.ordinal >= from.segment.ordinal && segment.ordinal <= to.segment.ordinal,
  );
  const spans = touched.map((segment) => ({
    ordinal: segment.ordinal,
    start: segment === from.segment ? from.offset : 0,
    end: segment === to.segment ? to.offset + 1 : segment.text.length,
  }));
  return {
    segmentStart: from.segment.ordinal,
    segmentEnd: to.segment.ordinal,
    quote: touched
      .map((segment, index) => segment.text.slice(spans[index]?.start, spans[index]?.end).trim())
      .join(' '),
    spans,
    locator: locator(from.segment, to.segment),
  };
}

export function locateQuote(quote: string, window: Segment[]): Omit<Citation, 'documentId'> | null {
  const place = findQuote(quote, window);
  return place && cite(place);
}

export function locator(start: Segment, end: Segment = start): string {
  const lines = start.line === end.line ? `line ${start.line}` : `lines ${start.line}–${end.line}`;
  return start.page === null ? lines : `page ${start.page}, ${lines}`;
}
