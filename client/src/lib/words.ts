import type {
  AnalysisListItem,
  Category,
  CheckId,
  DocumentFormat,
  DocumentKind,
  DocumentSummary,
  Severity,
  StageId,
  Verdict,
} from '@assay/shared';

export const KINDS: Record<DocumentKind, string> = {
  application_form: 'Application form',
  licence: 'Licence',
  financial_statement: 'Financial statement',
  bank_letter: 'Bank letter',
  agreement: 'Agreement',
  amendment: 'Amendment',
  other: 'Document',
};

export const VERDICTS: Record<Verdict, string> = {
  match: 'Agrees',
  equivalent: 'Agrees, written differently',
  conflict: 'Conflict',
  single: 'One source',
};

export const CATEGORIES: Record<Category, string> = {
  identity: 'Identity',
  licence: 'Licence',
  financial: 'Financial',
  date: 'Dates',
  obligation: 'Obligations',
  contact: 'Contact',
  other: 'Other details',
};

export const SEVERITIES: Record<Severity, string> = {
  high: 'High',
  medium: 'Medium',
  low: 'Low',
  info: 'For information',
};

export const STAGES: Record<StageId, string> = {
  plan: 'Read the instruction',
  extract: 'Read each document on its own',
  verify: 'Check every claim against its source',
  compare: 'Compare the verified facts',
  interpret: 'Explain what they mean',
};

export const CHECKS: Record<CheckId, string> = {
  source_exists: 'Cited line exists',
  quote_verbatim: 'Quote is word for word',
  value_in_quote: 'Value is in the quote',
  label_in_quote: 'Label fits the field',
  period_in_source: 'Period is in the document',
  entity_in_source: 'Company is in the document',
  type_valid: 'Value is valid',
};

export const count = (amount: number, one: string, many = `${one}s`) =>
  `${amount.toLocaleString('en-GB')} ${amount === 1 ? one : many}`;

export const listOf = (words: string[]) =>
  words.length < 2 ? (words[0] ?? '') : `${words.slice(0, -1).join(', ')} and ${words.at(-1)}`;

export const dateTime = (iso: string) =>
  new Date(iso).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' });

export const METHODS: Record<DocumentFormat, string> = {
  pdf: 'From the text inside the PDF',
  text: 'As plain text',
  csv: 'As a table, with each value beside its column heading',
  image: 'By recognising the letters in the picture',
};

/** How a document came in, in a few words. */
export const readAs = ({ format, pageCount, segmentCount, ocrConfidence }: DocumentSummary) =>
  ({
    pdf: `PDF, ${count(pageCount ?? 1, 'page')}`,
    text: `Text, ${count(segmentCount, 'line')}`,
    csv: `Table, ${count(segmentCount, 'row')}`,
    image: `Scan, ${ocrConfidence}% sure`,
  })[format];

export const outcomeOf = ({ status, conflicts }: AnalysisListItem) =>
  status === 'declined'
    ? 'Not answerable'
    : conflicts === null
      ? 'Completed'
      : conflicts === 0
        ? 'No conflicts'
        : count(conflicts, 'conflict');
