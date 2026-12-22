import type { DocumentKind, Fact, MissingItem, Segment } from '@assay/shared';
import { customFieldId, EXPECTED_FIELDS, fieldById, fieldByName } from './catalogue.ts';
import { locator } from './verify.ts';

export interface CheckedDocument {
  id: string;
  kind: DocumentKind;
  segments: Segment[];
}

const LABEL = /^\p{L}[^:|]{1,60}$/u;
const PLACEHOLDER =
  /^(?:[-–—_.\s]*|n\/?a|tbc|tbd|to be confirmed|to follow|not provided|not supplied|pending|unknown|none given)$/i;

/** "Label:" with nothing, or only a placeholder, after it. */
function readBlank(line: string): { label: string; written: string } | null {
  const colon = line.indexOf(':');
  const [label, written] = [line.slice(0, colon), line.slice(colon + 1).trim()];
  return colon > 0 && LABEL.test(label) && PLACEHOLDER.test(written)
    ? { label: label.trim(), written }
    : null;
}

const KIND_NAMES: Record<DocumentKind, string> = {
  application_form: 'An application form',
  licence: 'A licence',
  financial_statement: 'A financial statement',
  bank_letter: 'A bank letter',
  agreement: 'An agreement',
  amendment: 'An amendment',
  other: 'A document',
};

/**
 * Two kinds of gap: a field that is printed but left empty, which can be
 * quoted, and one a document of this kind would normally state but does not.
 */
export function findMissing(documents: CheckedDocument[], facts: Fact[]): MissingItem[] {
  return documents.flatMap((document) => {
    const stated = new Set(
      facts.filter((fact) => fact.citation.documentId === document.id).map((fact) => fact.field),
    );
    const blanks = document.segments
      .flatMap((segment, index) => blankField(document, segment, document.segments[index + 1]))
      .filter((item) => !stated.has(item.field));
    const known = new Set([...stated, ...blanks.map((item) => item.field)]);
    if (stated.has('applicant')) known.add('company_name');
    const absent = EXPECTED_FIELDS[document.kind]
      .filter((id) => !known.has(id))
      .map((id): MissingItem => {
        const label = fieldById(id)?.label ?? id;
        return {
          documentId: document.id,
          field: id,
          label,
          reason: 'not_stated',
          detail: `${KIND_NAMES[document.kind]} would usually state this.`,
          citation: null,
        };
      });
    return [...blanks, ...absent];
  });
}

function blankField(
  document: CheckedDocument,
  segment: Segment,
  next: Segment | undefined,
): MissingItem[] {
  const quote = segment.text.trim();
  const blank = readBlank(quote);
  if (!blank) return [];
  const { label, written } = blank;
  const definition = fieldByName(label);
  // "Terms:" above a paragraph is a heading. Only a known field is a blank then.
  if (!written && !definition && !(next && /^[^:]{2,60}:/.test(next.text))) return [];
  const start = segment.text.length - segment.text.trimStart().length;
  return [
    {
      documentId: document.id,
      field: definition?.id ?? customFieldId(label),
      label: definition?.label ?? label,
      reason: 'left_blank',
      detail: written ? `Entered as "${written}".` : 'The field is there but nothing was entered.',
      citation: {
        documentId: document.id,
        segmentStart: segment.ordinal,
        segmentEnd: segment.ordinal,
        quote,
        spans: [{ ordinal: segment.ordinal, start, end: start + quote.length }],
        locator: locator(segment),
      },
    },
  ];
}
