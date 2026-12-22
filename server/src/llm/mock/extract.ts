import type { Segment, ValueType } from '@assay/shared';
import { CELL_SEPARATOR } from '../../extract/csv.ts';
import { CATALOGUE, type FieldDefinition, fieldByName } from '../../facts/catalogue.ts';
import { normalise, normaliseName } from '../../facts/normalise.ts';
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

  for (const segment of segments) {
    const cells = segment.text.split(/\s{3,}/).map((cell) => cell.trim());
    if (segment.text.includes(CELL_SEPARATOR)) claims.push(...fromCsvRow(segment, segments));
    else if (
      cells.length > 1 &&
      cells.slice(1).some((cell) => /^(FY|Year )?\s?(19|20)\d{2}$/i.test(cell))
    ) {
      columns = cells;
    } else if (cells.length > 1 && fieldByName(cells[0] ?? '')) {
      claims.push(...fromTableRow(segment, cells, columns));
    } else {
      const pair = fromPair(segment);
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
      period: definition.type === 'money' ? period : null,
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
  const type: ValueType = normalise('date', value) && value.length < 25 ? 'date' : 'text';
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

function fromTableRow(segment: Segment, cells: string[], columns: string[]): RawClaim[] {
  const [label = '', ...values] = cells;
  const definition = fieldByName(label);
  if (!definition) return [];
  return values.flatMap((value, index) =>
    claim(
      definition,
      label,
      value,
      segment.ordinal,
      segment.text.trim(),
      PERIOD.exec(columns[index + 1] ?? '')?.[0] ?? null,
    ),
  );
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

  if (ROW_LABEL_HEADING.test(first.heading)) {
    const definition = fieldByName(first.value);
    return cells.slice(1).flatMap((cell, index) => {
      if (PLACEHOLDER.test(cell.value)) return [];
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
  return cells.flatMap((cell, index) => {
    const definition = fieldByName(cell.heading);
    if (!definition || PLACEHOLDER.test(cell.value)) return [];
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

function fromSentence(sentence: Sentence, segments: Segment[]): RawClaim[] {
  const lower = sentence.text.toLowerCase();
  const taken = new Set<string>();
  return PROSE_NAMES.flatMap(({ definition, name }) => {
    const at = lower.search(new RegExp(`\\b${name}\\b`));
    const pattern = VALUE_IN_PROSE[definition.type];
    if (at < 0 || !pattern || taken.has(definition.id)) return [];
    const after = sentence.text.slice(at + name.length, at + name.length + MAX_GAP);
    const match = pattern.exec(after);
    if (!match) return [];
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
