import type { Segment, ValueType } from '@assay/shared';
import { CELL_SEPARATOR } from '../../extract/csv.ts';
import { CATALOGUE, type FieldDefinition, fieldByName } from '../../facts/catalogue.ts';
import { hasPeriod, normalise, normaliseName } from '../../facts/normalise.ts';
import type { ExtractInput } from '../provider.ts';
import type { ClaimsReply } from '../schemas.ts';

type RawClaim = ClaimsReply['claims'][number];

/**
 * Stands in for a model by reading layout: "Label: value" lines, tables with
 * period columns, CSV rows, and sentences that name a known field. It reads
 * whatever it is given and has no knowledge of the sample documents.
 */
export function claimsFor({ segments }: ExtractInput): ClaimsReply {
  const claims: RawClaim[] = [];
  const prose: Segment[] = [];
  let columns: string[] = [];

  for (const [index, segment] of segments.entries()) {
    const markdownRow = /^\s*\|(.*)\|\s*$/.exec(segment.text)?.[1];
    const cells = (markdownRow?.split('|') ?? segment.text.split(/\s{3,}/)).map((cell) =>
      cell.trim(),
    );
    if (!markdownRow && segment.text.includes(CELL_SEPARATOR))
      claims.push(...fromCsvRow(segment, segments));
    else if (isPeriodHeading(cells)) columns = cells;
    else if (cells.length > 1 && fieldByName(cells[0] ?? '')) {
      claims.push(...fromTableRow(segment, cells, columns));
    } else {
      const pair = fromPair(segment) ?? fromSplitPair(segments, index);
      if (pair) claims.push(...pair);
      else prose.push(segment);
    }
  }
  return { claims: [...claims, ...fromProse(prose)] };
}

const PERIOD = /\b(?:FY\s?)?(?:19|20)\d{2}\b/i;

function claim(
  definition: FieldDefinition,
  label: string,
  value: string,
  segment: number,
  quote: string,
  period: string | null = null,
): RawClaim[] {
  if (normalise(definition.type, value) === null) return [];
  return [
    {
      field: definition.id,
      label,
      type: definition.type,
      value,
      period: hasPeriod(definition.type) ? period : null,
      entity: null,
      segment,
      quote,
    },
  ];
}

const PLACEHOLDER =
  /^([-–—_.\s]*|n\/?a|tb[cd]|to be confirmed|to follow|not (provided|supplied)|pending|unknown|none given)$/i;

function fromPair(segment: Segment): RawClaim[] | null {
  const match = /^\s*([\p{L}][^:]{1,60}):\s*(.*)$/u.exec(segment.text);
  const rawLabel = match?.[1]?.trim();
  if (!rawLabel || /^(section|part|clause|page|note|schedule|appendix)\b/i.test(rawLabel))
    return null;
  const value = match?.[2]?.trim() ?? '';
  if (value === '' && fieldByName(rawLabel)) return null;
  if (PLACEHOLDER.test(value)) return [];
  const label = rawLabel.replace(/\s*\(.*\)\s*$/, '');
  const quote = segment.text.trim();
  const definition = fieldByName(label);
  if (definition) {
    return claim(
      definition,
      label,
      value,
      segment.ordinal,
      quote,
      PERIOD.exec(rawLabel)?.[0] ?? null,
    );
  }
  if (label.split(' ').length > 5 || value.length > 120) return null;
  const type = typeOf(value);
  return [
    {
      field: 'custom',
      label,
      type,
      value,
      period: null,
      entity: null,
      segment: segment.ordinal,
      quote,
    },
  ];
}

function typeOf(value: string): ValueType {
  if (value.length < 25 && normalise('date', value)) return 'date';
  return VALUE_IN_PROSE.money?.exec(value)?.[0] === value ? 'money' : 'text';
}

/** "Registered address:" with the address on the lines under it. */
function fromSplitPair(segments: Segment[], index: number): RawClaim[] | null {
  const segment = segments[index];
  const label = /^\s*(\p{L}[^:]{1,60}):\s*$/u.exec(segment?.text ?? '')?.[1];
  const definition = label ? fieldByName(label) : undefined;
  if (!segment || !label || !definition) return null;
  const lines: string[] = [];
  let previous = segment;
  for (const next of segments.slice(index + 1, index + 1 + MAX_ADDRESS_LINES)) {
    if (!follows(previous, next) || next.text.includes(':') || next.line > previous.line + 1) break;
    lines.push(next.text.trim());
    previous = next;
    if (definition.type !== 'address') break;
  }
  const value = lines.join(' ');
  // A heading can follow a field left blank. Anything worth reading here has a digit in it.
  if (!/\d/.test(value)) return [];
  return claim(definition, label, value, segment.ordinal, `${segment.text.trim()} ${value}`);
}

const MAX_ADDRESS_LINES = 4;

const YEAR = /\b(?:19|20)\d{2}\b/;

/** "Item  FY2025  FY2024" or "31 Dec 2025  31 Dec 2024", with or without other columns. */
function isPeriodHeading(cells: string[]): boolean {
  if (cells.length < 2 || fieldByName(cells[0] ?? '')) return false;
  const years = cells.filter((cell) => cell.length <= 40 && YEAR.test(cell)).length;
  return years > 1 || cells.slice(1).some((cell) => /^(FY|Year )?\s?(19|20)\d{2}$/i.test(cell));
}

/** Once some columns are years, one that is not holds notes or changes, not another year's figure. */
const isPeriodColumn = (heading: string, headings: string[]): boolean =>
  YEAR.test(heading) || PERIOD.test(heading) || !headings.some((other) => PERIOD.test(other));

function fromTableRow(segment: Segment, cells: string[], columns: string[]): RawClaim[] {
  const [label = '', ...values] = cells;
  const definition = fieldByName(label);
  if (!definition) return [];
  // Lined up from the right: a notes column is often left empty, the last year never is.
  const shift = columns.length - values.length;
  return values.flatMap((value, index) => {
    const heading = columns[index + shift] ?? '';
    return isPeriodColumn(heading, columns)
      ? claim(
          definition,
          label,
          value,
          segment.ordinal,
          segment.text.trim(),
          PERIOD.exec(heading)?.[0] ?? null,
        )
      : [];
  });
}

const ROW_LABEL_HEADING =
  /^(item|metric|field|description|particulars|line item|account|category|name of field)$/i;

function fromCsvRow(segment: Segment, all: Segment[]): RawClaim[] {
  const raw = segment.text.split(CELL_SEPARATOR);
  const cells = raw.map((cell) => {
    const at = cell.indexOf(': ');
    return at < 0
      ? { heading: cell.replace(/:\s*$/, ''), value: '' }
      : { heading: cell.slice(0, at), value: cell.slice(at + 2).trim() };
  });
  const [first] = cells;
  // The heading row has no values.
  if (!first || cells.every((cell) => cell.value === '')) return [];
  const quoteTo = (index: number) => raw.slice(0, index + 1).join(CELL_SEPARATOR);

  const headings = cells.slice(1).map((cell) => cell.heading);
  if (ROW_LABEL_HEADING.test(first.heading)) {
    const definition = fieldByName(first.value);
    return cells.slice(1).flatMap((cell, index) => {
      if (PLACEHOLDER.test(cell.value) || !isPeriodColumn(cell.heading, headings)) return [];
      const quote = quoteTo(index + 1);
      if (definition) {
        return claim(
          definition,
          first.value,
          cell.value,
          segment.ordinal,
          quote,
          PERIOD.exec(cell.heading)?.[0] ?? null,
        );
      }
      return first.value && index === 0
        ? [
            {
              field: 'custom',
              label: first.value,
              type: 'text' as const,
              value: cell.value,
              period: null,
              entity: null,
              segment: segment.ordinal,
              quote,
            },
          ]
        : [];
    });
  }

  const company =
    cells.find((cell) => fieldByName(cell.heading)?.id === 'company_name')?.value ?? null;
  const period =
    cells
      .map(
        (cell) => PERIOD.exec(/year|period/i.test(cell.heading) ? cell.value : cell.heading)?.[0],
      )
      .find(Boolean) ?? null;
  const entity = company && companiesIn(all).size > 1 ? company : null;
  const named = !company && !fieldByName(first.heading) && !PERIOD.test(first.value);
  return cells.flatMap((cell, index) => {
    const definition = fieldByName(cell.heading);
    if (!definition || PLACEHOLDER.test(cell.value)) return [];
    // "Region: North" makes this the north's revenue, not another figure for the company's.
    if (named && first.value) {
      const label = `${quoteTo(index - 1)}${CELL_SEPARATOR}${cell.heading}`;
      return claim(definition, label, cell.value, segment.ordinal, quoteTo(index), period).map(
        (item) => ({ ...item, field: 'custom' }),
      );
    }
    return claim(
      definition,
      cell.heading.replace(/\s*\(.*\)\s*$/, ''),
      cell.value,
      segment.ordinal,
      quoteTo(index),
      PERIOD.exec(cell.heading)?.[0] ?? period,
    ).map((item) => ({ ...item, entity }));
  });
}

function companiesIn(segments: Segment[]): Set<string> {
  const names = segments.flatMap((segment) =>
    segment.text.split(CELL_SEPARATOR).flatMap((cell) => {
      const [heading = '', value = ''] = cell.split(/: (.*)/s);
      return value && fieldByName(heading)?.id === 'company_name' ? [normaliseName(value)] : [];
    }),
  );
  return new Set(names);
}

interface Sentence {
  text: string;
  segment: number;
}

const HEADING = /^\s*(\d+(\.\d+)*[.)]\s+)?[\p{Lu}][^.;:]{0,60}$/u;

const SENTENCE_BREAK = /(?<=(?<!\b(?:Ltd|No|St|Co|Mr|Ms|Dr|Inc|Rd))[.;!?])\s+(?=[\p{Lu}(])/u;

/** Rejoins sentences that were wrapped over several lines. */
export function sentencesIn(segments: Segment[]): Sentence[] {
  const sentences: Sentence[] = [];
  let unfinished = false;
  segments.forEach((segment, index) => {
    const isHeading = /^\s*\d+(\.\d+)*[.)]\s+\S/.test(segment.text) && HEADING.test(segment.text);
    if (isHeading) {
      unfinished = false;
      return;
    }
    if (!follows(segments[index - 1], segment)) unfinished = false;
    for (const part of segment.text.trim().split(SENTENCE_BREAK)) {
      const last = sentences.at(-1);
      if (unfinished && last) last.text += ` ${part}`;
      else sentences.push({ text: part, segment: segment.ordinal });
      unfinished = !/[.;!?]$/.test(part);
    }
  });
  return sentences;
}

const follows = (previous: Segment | undefined, segment: Segment): boolean =>
  previous !== undefined &&
  previous.ordinal + 1 === segment.ordinal &&
  previous.line + 1 >= segment.line &&
  previous.page === segment.page;

const OBLIGATION = /\b(shall|must|undertakes? to|agrees? to|(?:is|are) (?:required|obliged) to)\b/i;

const VALUE_IN_PROSE: Partial<Record<ValueType, RegExp>> = {
  money:
    /(?:\b(?:EUR|GBP|USD|INR|AED)\s?|[€£$₹]\s?)\d[\d,]*(?:\.\d+)?(?:\s?(?:thousand|million|billion|mn|bn|[kmb])\b)?/i,
  percent: /\d+(?:\.\d+)?\s?%/,
  date: /\b\d{1,2}(?:st|nd|rd|th)?\s+[A-Z][a-z]{2,8}\s+\d{4}\b|\b\d{4}-\d{2}-\d{2}\b|\b\d{1,2}\/\d{1,2}\/\d{4}\b/,
  identifier: /\b(?=[A-Z0-9/-]*\d)[A-Z0-9][A-Z0-9/-]{4,}\b/,
};

const PROSE_NAMES = CATALOGUE.flatMap((definition) =>
  definition.names
    .filter((name) => name.includes(' ') || ['revenue', 'turnover', 'ebitda'].includes(name))
    .map((name) => ({ definition, name })),
).sort((a, b) => b.name.length - a.name.length);

const MAX_GAP = 90;

function fromProse(segments: Segment[]): RawClaim[] {
  return sentencesIn(segments).flatMap((sentence) => {
    if (OBLIGATION.test(sentence.text)) {
      return [
        // "The rate shall be 5.75%" sets a term. "Revenue must not fall below" does not state one.
        ...fromSentence(
          sentence,
          segments,
          /^\s*(?:shall|must|will) be\s+(?:fixed at |set at )?$/i,
        ),
        {
          field: 'obligation',
          label: null,
          type: 'text' as const,
          value: sentence.text,
          period: null,
          entity: null,
          segment: sentence.segment,
          quote: sentence.text,
        },
      ];
    }
    return fromSentence(sentence, segments);
  });
}

function fromSentence(sentence: Sentence, segments: Segment[], joined = /^/): RawClaim[] {
  const lower = sentence.text.toLowerCase();
  const taken = new Set<string>();
  return PROSE_NAMES.flatMap(({ definition, name }) => {
    const at = lower.search(new RegExp(`\\b${name}\\b`));
    const pattern = VALUE_IN_PROSE[definition.type];
    if (at < 0 || !pattern || taken.has(definition.id)) return [];
    const after = sentence.text.slice(at + name.length, at + name.length + MAX_GAP);
    let match = pattern.exec(after);
    // "Rose by 300,000 to 4,850,000": the figure is where it ended up.
    if (match && /\b(?:by|from)\s+$/i.test(after.slice(0, match.index))) {
      const from = match.index + match[0].length;
      const next = pattern.exec(after.slice(from));
      if (!next || !/\bto\s+$/i.test(after.slice(from, from + next.index))) return [];
      match = Object.assign(next, { index: from + next.index });
    }
    if (!match || !joined.test(after.slice(0, match.index))) return [];
    taken.add(definition.id);
    const end = at + name.length + match.index + match[0].length;
    const quote = sentence.text.slice(at, end);
    return claim(
      definition,
      sentence.text.slice(at, at + name.length),
      match[0],
      lineOf(sentence, at, segments),
      quote,
      PERIOD.exec(after.slice(0, match.index))?.[0] ?? null,
    );
  });
}

/** The line a position in a rejoined sentence came from. */
function lineOf(sentence: Sentence, position: number, segments: Segment[]): number {
  const start = segments.findIndex((segment) => segment.ordinal === sentence.segment);
  const head = sentence.text.slice(0, 20);
  let consumed = -(segments[start]?.text.trim().lastIndexOf(head) ?? 0);
  for (let index = start; index < segments.length; index++) {
    consumed += (segments[index]?.text.trim().length ?? 0) + 1;
    if (consumed > position) return segments[index]?.ordinal ?? sentence.segment;
  }
  return sentence.segment;
}
