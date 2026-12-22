import type { Category, ViewId } from '@assay/shared';
import { CATALOGUE } from '../../facts/catalogue.ts';
import type { PlanInput } from '../provider.ts';
import type { PlanReply } from '../schemas.ts';

const VIEW_WORDS: [ViewId, RegExp][] = [
  [
    'discrepancies',
    /\b(discrepanc\w*|inconsisten\w*|mismatch\w*|differ\w*|conflict\w*|contradict\w*|disagree\w*|verify|reconcile)\b/i,
  ],
  [
    'comparison',
    /\b(compar\w*|versus|vs|side by side|across|contrast|against|financial position|benchmark)\b/i,
  ],
  ['missing', /\b(missing|absent|gaps?|incomplete|blank|omitted|not provided)\b/i],
  [
    'obligations',
    /\b(obligat\w*|covenants?|duties|commitments?|must|responsibilit\w*|undertakings?)\b/i,
  ],
  ['key_values', /\b(extract|list|key|pull out|what (is|are)|show|find|details?)\b/i],
];

const CATEGORY_WORDS: [Category, RegExp][] = [
  ['financial', /\b(financ\w*|figures?|amounts?|money|profit\w*|balance|margins?)\b/i],
  ['licence', /\b(licen[cs]\w*|permits?)\b/i],
  ['date', /\b(dates?|deadlines?|when|expir\w*|timeline)\b/i],
  ['obligation', /\b(obligat\w*|covenants?|duties|commitments?|undertakings?)\b/i],
  ['identity', /\b(names?|address\w*|identity|registration|compan(y|ies) details)\b/i],
  ['contact', /\b(contacts?|e-?mails?|phones?)\b/i],
];

const OUT_OF_SCOPE: [RegExp, string][] = [
  [
    /\b(predict\w*|forecast\w*|project(ed|ion)s?\b|will (they|it|the)|likely to|next (year|quarter)|future)\b/i,
    'This asks what will happen. The documents record what was stated when they were written, and a projection from them would look better supported than it is.',
  ],
  [
    /\b(should (we|i|the bank)|approve|reject|decline (the|this|it|them|or)|recommend\w*|creditworth\w*|safe to lend|(good|better|best|safest) (investment|bet|choice)|invest in|is it legal|enforceable)\b/i,
    'This asks for a decision. Assay reports what the documents say and where they disagree. Judging the application is left to the person responsible for it.',
  ],
  [
    /\b(market share|competitors?|industry average|news|weather|share price|online|internet|google)\b/i,
    'This needs information from outside the documents, and nothing outside them is read.',
  ],
];

const SUGGESTIONS = [
  'Identify inconsistencies between the application form and supporting documents.',
  'Extract key dates, obligations, financial values and missing information.',
  'Compare the financial position of the companies in these documents.',
];

export function planFor({ instruction }: PlanInput): PlanReply {
  const refusal = OUT_OF_SCOPE.find(([pattern]) => pattern.test(instruction));
  if (refusal) {
    return {
      views: [],
      categories: [],
      fields: [],
      reading: 'Not something the documents can answer.',
      declined: { reason: refusal[1], suggestions: SUGGESTIONS },
    };
  }

  const matches = <T>(list: [T, RegExp][]) =>
    list.filter(([, pattern]) => pattern.test(instruction)).map(([id]) => id);
  const views = matches(VIEW_WORDS);
  const fields = namedFields(instruction);
  // "Revenue figures" asks for revenue, not for everything financial.
  const categories = matches(CATEGORY_WORDS).filter(
    (category) =>
      !CATALOGUE.some((field) => fields.includes(field.id) && field.category === category),
  );
  if (categories.includes('obligation') && !views.includes('obligations'))
    views.push('obligations');
  const broad = views.length === 0 && categories.length === 0 && fields.length === 0;
  const scope = [
    ...categories.map((category) =>
      category === 'obligation' ? 'obligations' : `${category} details`,
    ),
    ...fields.map((id) => CATALOGUE.find((field) => field.id === id)?.label.toLowerCase() ?? id),
  ];
  return {
    views: views.length === 0 ? ['discrepancies', 'comparison', 'missing'] : views,
    categories,
    fields,
    reading: broad
      ? 'The instruction names nothing specific, so everything is reported.'
      : scope.length > 0
        ? `Limited to ${scope.join(', ')}.`
        : 'Covers every field in the documents.',
    declined: null,
  };
}

function namedFields(instruction: string): string[] {
  const text = ` ${instruction
    .toLowerCase()
    .replace(/[^a-z0-9' ]+/g, ' ')
    .replace(/\s+/g, ' ')} `;
  return CATALOGUE.filter((field) =>
    field.names.some(
      (name) =>
        (name.includes(' ') ||
          [
            'revenue',
            'turnover',
            'ebitda',
            'cash',
            'equity',
            'lender',
            'employees',
            'headcount',
          ].includes(name)) &&
        (text.includes(` ${name} `) || text.includes(` ${name}s `)),
    ),
  ).map((field) => field.id);
}
