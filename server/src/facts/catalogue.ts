import type { Category, DocumentKind, ValueType } from '@assay/shared';

export interface FieldDefinition {
  id: string;
  label: string;
  category: Category;
  type: ValueType;
  /** Ways documents name this field, lower case. */
  names: string[];
}

const field = (
  id: string,
  label: string,
  category: Category,
  type: ValueType,
  ...names: string[]
): FieldDefinition => ({ id, label, category, type, names: [label.toLowerCase(), ...names] });

/** Fields that can be compared across documents however each one words them. */
export const CATALOGUE: FieldDefinition[] = [
  field(
    'company_name',
    'Company name',
    'identity',
    'name',
    'legal name',
    'registered name',
    'business name',
    'name of business',
    'licensee',
    'licence holder',
    'license holder',
    'account holder',
    'borrower',
    'customer name',
    'entity name',
    'company',
    'entity',
    'tenant',
  ),
  field('applicant', 'Applicant', 'identity', 'name', 'applicant name'),
  field('trading_name', 'Trading name', 'identity', 'name', 'trading as', 'doing business as'),
  field('lender', 'Lender', 'identity', 'name', 'lender name'),
  field(
    'registration_number',
    'Registration number',
    'identity',
    'identifier',
    'company registration number',
    'company number',
    'registered number',
    'company registration no',
    'cro number',
  ),
  field(
    'tax_number',
    'Tax registration number',
    'identity',
    'identifier',
    'tax number',
    'tax id',
    'vat number',
    'vat registration number',
    'tax reference',
  ),
  field(
    'registered_address',
    'Registered address',
    'identity',
    'address',
    'address',
    'registered office',
    'business address',
    'company address',
    'office address',
  ),
  field(
    'incorporation_date',
    'Date of incorporation',
    'identity',
    'date',
    'incorporation date',
    'incorporated on',
    'date incorporated',
  ),
  field(
    'employees',
    'Number of employees',
    'identity',
    'number',
    'employees',
    'headcount',
    'staff',
  ),
  field(
    'licence_number',
    'Licence number',
    'licence',
    'identifier',
    'license number',
    'licence no',
    'license no',
    'permit number',
  ),
  field('licence_type', 'Licence type', 'licence', 'text', 'license type', 'licensed activity'),
  field(
    'licence_issue_date',
    'Licence issue date',
    'licence',
    'date',
    'issue date',
    'date of issue',
    'license issue date',
  ),
  field(
    'licence_expiry',
    'Licence expiry date',
    'licence',
    'date',
    'expiry date',
    'license expiry date',
    'expiration date',
    'valid until',
    'licence expiry',
    'date of expiry',
  ),
  field(
    'licence_authority',
    'Issuing authority',
    'licence',
    'name',
    'licensing authority',
    'issued by',
  ),
  field(
    'revenue',
    'Revenue',
    'financial',
    'money',
    'annual revenue',
    'total revenue',
    'turnover',
    'annual turnover',
    'net sales',
    'sales',
  ),
  field('gross_profit', 'Gross profit', 'financial', 'money'),
  field(
    'net_profit',
    'Net profit',
    'financial',
    'money',
    'net income',
    'profit after tax',
    'net profit after tax',
    'profit for the year',
  ),
  field('ebitda', 'EBITDA', 'financial', 'money'),
  field('total_assets', 'Total assets', 'financial', 'money', 'assets'),
  field('total_liabilities', 'Total liabilities', 'financial', 'money', 'liabilities'),
  field(
    'equity',
    'Equity',
    'financial',
    'money',
    'total equity',
    "shareholders' equity",
    'shareholders funds',
    'net assets',
  ),
  field(
    'cash',
    'Cash',
    'financial',
    'money',
    'cash at bank',
    'cash and cash equivalents',
    'cash balance',
  ),
  field(
    'facility_amount',
    'Facility amount',
    'financial',
    'money',
    'requested facility',
    'loan amount',
    'amount requested',
    'facility requested',
    'principal amount',
    'credit limit',
  ),
  field(
    'interest_rate',
    'Interest rate',
    'financial',
    'percent',
    'rate of interest',
    'annual interest rate',
  ),
  field('agreement_date', 'Agreement date', 'date', 'date', 'date of agreement'),
  field('start_date', 'Start date', 'date', 'date', 'effective date', 'commencement date'),
  field(
    'maturity_date',
    'Maturity date',
    'date',
    'date',
    'final repayment date',
    'termination date',
    'end date',
  ),
  field('letter_date', 'Date of letter', 'date', 'date', 'letter date', 'statement date'),
  field('contact_name', 'Contact name', 'contact', 'name', 'contact person', 'primary contact'),
  field('contact_email', 'Contact email', 'contact', 'text', 'email', 'email address', 'e-mail'),
  field(
    'contact_phone',
    'Contact phone',
    'contact',
    'identifier',
    'phone',
    'telephone',
    'phone number',
  ),
];

/** A party has one licence, but a document may name several people, places and parties. */
export const mayRepeat = (id: string): boolean =>
  id.startsWith('custom_') ||
  ['company_name', 'applicant', 'registered_address'].includes(id) ||
  byId.get(id)?.category === 'contact';

const byId = new Map(CATALOGUE.map((definition) => [definition.id, definition]));
const byName = new Map(
  CATALOGUE.flatMap((definition) => definition.names.map((name) => [name, definition] as const)),
);

export const fieldById = (id: string): FieldDefinition | undefined => byId.get(id);

const cleanName = (text: string) =>
  text
    .toLowerCase()
    .replace(/\(.*?\)/g, ' ')
    .replace(/[’]/g, "'")
    .replace(/[^\p{L}\p{M}\p{N}' -]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();

export const fieldByName = (text: string): FieldDefinition | undefined =>
  byName.get(cleanName(text));

/** An id for something a document names that the catalogue does not. */
export function customFieldId(label: string): string {
  return `custom_${cleanName(label).replace(/ /g, '_').slice(0, 120)}`;
}

/** Where a provider puts a value that the document gives no name to. */
export const UNNAMED = { label: 'Other detail', id: customFieldId('Other detail') };

/** What a reviewer would expect each kind of document to state. */
export const EXPECTED_FIELDS: Record<DocumentKind, string[]> = {
  application_form: [
    'company_name',
    'registration_number',
    'tax_number',
    'registered_address',
    'licence_number',
    'licence_expiry',
    'revenue',
    'contact_phone',
  ],
  licence: [
    'company_name',
    'licence_number',
    'licence_expiry',
    'registered_address',
    'licence_authority',
  ],
  financial_statement: [
    'company_name',
    'revenue',
    'net_profit',
    'total_assets',
    'total_liabilities',
    'cash',
  ],
  bank_letter: ['company_name', 'letter_date'],
  agreement: [
    'company_name',
    'lender',
    'agreement_date',
    'facility_amount',
    'interest_rate',
    'maturity_date',
  ],
  amendment: ['company_name', 'letter_date'],
  other: [],
};

const KIND_SIGNALS: [DocumentKind, RegExp][] = [
  ['amendment', /\bamendment\b/i],
  ['application_form', /\bapplication( form)?\b/i],
  ['licence', /\b(licen[cs]e|permit)\b/i],
  ['agreement', /\b(agreement|contract|deed)\b/i],
  ['bank_letter', /\b(reference letter|bank reference|to whom it may concern)\b/i],
  [
    'financial_statement',
    /\b(financial statement|balance sheet|annual results|income statement|profit and loss|investor note)\b/i,
  ],
];

/** Reads the title area first, then the file name, then the shape of the content. */
export function classifyKind(fileName: string, lines: string[]): DocumentKind {
  const title = lines.slice(0, 3).join('\n');
  const name = fileName.replace(/[-_.]+/g, ' ');
  for (const text of [title, name]) {
    const hit = KIND_SIGNALS.find(([, pattern]) => pattern.test(text));
    if (hit) return hit[0];
  }
  const body = lines.join('\n').toLowerCase();
  const statementLines = ['revenue', 'net profit', 'total assets', 'total liabilities'];
  return statementLines.filter((line) => body.includes(line)).length >= 3
    ? 'financial_statement'
    : 'other';
}
