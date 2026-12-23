import type { Fact } from '@assay/shared';
import { describe, expect, test } from 'vitest';
import { compareValues, sameCompany } from '../src/facts/agree.ts';
import { fieldById, UNNAMED } from '../src/facts/catalogue.ts';
import { compare } from '../src/facts/compare.ts';
import { findMissing } from '../src/facts/missing.ts';
import { normalise, parseDate, parseMoney } from '../src/facts/normalise.ts';
import { segmentsOf } from './helpers.ts';

let next = 0;
function fact(documentId: string, field: string, value: string, extra: Partial<Fact> = {}): Fact {
  const definition = fieldById(field);
  if (!definition) throw new Error(`Unknown field ${field}`);
  next += 1;
  return {
    id: `f${next}`,
    field,
    label: definition.label,
    category: definition.category,
    valueType: definition.type,
    value,
    normalized: normalise(definition.type, value) ?? 'INVALID',
    period: null,
    entity: null,
    labelStated: true,
    citation: {
      documentId,
      segmentStart: 0,
      segmentEnd: 0,
      quote: value,
      spans: [],
      locator: 'line 1',
    },
    ...extra,
  };
}

const documents = ['a', 'b', 'c'].map((id) => ({ id, tag: id.toUpperCase(), name: `${id}.txt` }));
const verdictOf = (facts: Fact[], field: string) =>
  compare(documents, facts)
    .rows.filter((row) => row.field === field)
    .map((row) => row.verdict);

describe('reading values', () => {
  test.each([
    ['EUR 4,850,000', 4_850_000, 'EUR'],
    ['€4.85m', 4_850_000, 'EUR'],
    ['(GBP 420,000)', -420_000, 'GBP'],
    ['-$1.5 billion', -1_500_000_000, 'USD'],
    ['₹12,34,567', 1_234_567, 'INR'],
    ['4850000', 4_850_000, null],
  ])('money: %s', (text, amount, currency) => {
    expect(parseMoney(text)).toMatchObject({ amount, currency });
  });

  test.each([
    ['28 February 2027', '2027-02-28'],
    ['February 28, 2027', '2027-02-28'],
    ['1st March 2024', '2024-03-01'],
    ['2027-02-28', '2027-02-28'],
    ['28/02/2027', '2027-02-28'],
    ['02/28/2027', '2027-02-28'],
  ])('date: %s', (text, iso) => {
    expect(parseDate(text)).toMatchObject({ iso, ambiguous: false });
  });

  test('says when a numeric date could be read two ways', () => {
    expect(parseDate('03/04/2026')).toEqual({ iso: '2026-04-03', ambiguous: true });
  });

  test.each(['30 February 2026', '2026-13-01', '99 Smarch 2026'])('refuses %s', (text) => {
    expect(parseDate(text)).toBeNull();
  });
});

test.each([
  ['percent', '5.75%', '5.75%'],
  ['percent', 'Fixed at 5.75% per annum', '5.75%'],
  ['percent', '-3%', '-3%'],
  ['percent', '−3%', '-3%'],
  ['percent', '5-7%', null],
  ['percent', '5% – 7%', null],
  ['percent', '(3%)', null],
  ['percent', '2% above base, now 5%', null],
  ['money', 'EUR −420,000', 'EUR -420000'],
  ['money', 'Loss in million (420,000)', '? -420000'],
  ['money', 'Loss in euros (EUR 420,000)', 'EUR -420000'],
  ['money', 'one-off items (420,000)', '? -420000'],
  ['money', 'year one (420,000)', '? -420000'],
  ['money', 'Five million euros (EUR 5,000,000)', 'EUR 5000000'],
  ['money', 'Twenty-five thousand euros (EUR 25,000)', 'EUR 25000'],
] as const)('sign and range, %s: %s', (type, text, expected) => {
  expect(normalise(type, text)).toBe(expected);
});

describe('deciding whether two values agree', () => {
  test.each<[string, string, string, 'same' | 'equivalent' | 'different']>([
    ['company_name', 'Marlowe & Finch Ltd', 'Marlowe and Finch Limited', 'equivalent'],
    ['company_name', 'Marlowe & Finch Ltd', 'Marlow & Finch Ltd', 'different'],
    ['registered_address', '14 Quay St., Galway', '14 Quay Street, Galway', 'equivalent'],
    ['registered_address', '14 Quay Street, Galway', '41 Quay Street, Galway', 'different'],
    [
      'registered_address',
      '14 Quay Street, Galway',
      '14 Quay Street, Galway, H91 X2P7',
      'equivalent',
    ],
    ['licence_number', 'TL-2024-08871', 'TL 2024 08871', 'equivalent'],
    ['licence_number', 'TL-2024-08871', 'TL-2024-08817', 'different'],
    ['licence_expiry', '28 February 2027', '2027-02-28', 'equivalent'],
    ['revenue', 'EUR 4,580,000', 'EUR 4.6 million', 'equivalent'],
    ['revenue', 'EUR 4,850,000', 'EUR 4.6 million', 'different'],
    ['revenue', 'EUR 1 million', 'EUR 500,000', 'different'],
    ['revenue', 'EUR 5 million', 'EUR 5,450,000', 'different'],
    ['revenue', 'EUR 5,000,000', 'Five million euros (EUR 5,000,000)', 'equivalent'],
    ['revenue', 'EUR 5,000,000', '(EUR 5,000,000)', 'different'],
    ['revenue', 'EUR 1,250,000', 'EUR 1.250.000,00', 'equivalent'],
    ['revenue', 'Rs 45,00,000', 'Rs 45 lakh', 'equivalent'],
    ['revenue', 'EUR 4,580,000', 'GBP 4,580,000', 'different'],
    ['interest_rate', '5.75%', '5.750 %', 'equivalent'],
  ])('%s: %s / %s is %s', (field, a, b, expected) => {
    const [left, right] = [fact('a', field, a), fact('b', field, b)];
    expect(compareValues(left, right).agreement).toBe(expected);
    expect(compareValues(right, left).agreement).toBe(expected);
  });

  test('explains a conflict in terms a reviewer can act on', () => {
    const note = (field: string, a: string, b: string) =>
      compareValues(fact('a', field, a), fact('b', field, b)).note;
    expect(note('licence_number', 'TL-08871', 'TL-08817')).toBe(
      'Same characters in a different order.',
    );
    expect(note('revenue', 'EUR 4,850,000', 'EUR 4,580,000')).toBe('EUR 270,000 apart (5.6%).');
    expect(note('revenue', 'EUR 5,000', 'EUR 5')).toContain('thousands');
    expect(note('licence_expiry', '28 February 2027', '28 February 2026')).toBe('365 days apart.');
  });
});

test('a long list of conflicts is summed up', () => {
  const tags = ['a', 'b', 'c', 'd'];
  const { rows } = compare(
    tags.map((id) => ({ id, tag: id.toUpperCase(), name: id })),
    tags.map((id, index) => fact(id, 'licence_number', `TL-${index}${index}${index}`)),
  );
  expect(rows[0]?.note).toBe(
    'A and B: 3 characters differ. A and C: 3 characters differ. Other pairs differ too.',
  );
});

test('a misspelling is explained once, however many ways the right name is written', () => {
  const { rows } = compare(
    ['a', 'b', 'c'].map((id) => ({ id, tag: id.toUpperCase(), name: `${id}.txt` })),
    [
      fact('a', 'company_name', 'Marlowe & Finch Ltd'),
      fact('b', 'company_name', 'Marlowe and Finch Limited'),
      fact('c', 'company_name', 'Marlowe Finch Ltd'),
    ],
  );
  expect(rows.map((row) => [row.verdict, row.note])).toEqual([
    ['conflict', 'Document A has “and” or “&”, document C does not.'],
  ]);
});

describe('grouping documents by company', () => {
  test('different companies are set side by side, never called a discrepancy', () => {
    const { subjects, rows, assumptions } = compare(documents, [
      fact('a', 'company_name', 'Alder Freight plc'),
      fact('a', 'revenue', 'EUR 10'),
      fact('b', 'company_name', 'Brindle Foods Ltd'),
      fact('b', 'revenue', 'EUR 99'),
    ]);
    expect(subjects.map((subject) => subject.name)).toEqual([
      'Alder Freight plc',
      'Brindle Foods Ltd',
    ]);
    expect(rows.some((row) => row.verdict === 'conflict')).toBe(false);
    expect(assumptions[0]).toContain('2 different companies');
  });

  test('a shared registration number joins documents whose names do not match', () => {
    const facts = [
      fact('a', 'company_name', 'Marlowe & Finch Trading Ltd'),
      fact('a', 'registration_number', 'IE 604417'),
      fact('b', 'company_name', 'MFT Holdings'),
      fact('b', 'registration_number', 'IE604417'),
    ];
    expect(compare(documents, facts).subjects).toHaveLength(1);
    expect(verdictOf(facts, 'company_name')).toEqual(['conflict']);
  });

  test('one file covering several companies is split between them', () => {
    const row = (entity: string, revenue: string) => [
      fact('a', 'company_name', entity, { entity }),
      fact('a', 'revenue', revenue, { entity }),
    ];
    const { subjects, rows } = compare(documents, [
      ...row('Alder Freight', 'EUR 10'),
      ...row('Brindle Foods', 'EUR 99'),
    ]);
    expect(subjects).toHaveLength(2);
    expect(rows.every((candidate) => candidate.verdict === 'single')).toBe(true);
  });

  test.each([
    ['Marlowe & Finch Trading Limited', 'Marlowe Finch Trading Ltd', true],
    ['Corrib Software DAC', 'Corrib Softwore DAC', true],
    ['Alder Freight plc', 'Alder Foods plc', false],
    ['Harbour Fund I Ltd', 'Harbour Fund II Ltd', false],
  ])('%s / %s', (a, b, expected) => {
    expect(sameCompany(a, b)).toBe(expected);
  });
});

describe('lining up periods', () => {
  test('different years are different rows, not a conflict', () => {
    const facts = [
      fact('a', 'revenue', 'EUR 10', { period: 'FY2025' }),
      fact('b', 'revenue', 'EUR 20', { period: 'FY2024' }),
    ];
    expect(verdictOf(facts, 'revenue')).toEqual(['single', 'single']);
  });

  test('an undated figure is compared with the latest year, and that is disclosed', () => {
    const facts = [
      fact('a', 'revenue', 'EUR 10'),
      fact('b', 'revenue', 'EUR 20', { period: 'FY2025' }),
      fact('b', 'revenue', 'EUR 10', { period: 'FY2024' }),
    ];
    expect(verdictOf(facts, 'revenue')).toEqual(['conflict', 'single']);
    expect(compare(documents, facts).assumptions.join()).toContain('compared with FY2025');
  });

  test('one document contradicting itself is a conflict', () => {
    expect(
      verdictOf(
        [fact('a', 'licence_number', 'TL-1000'), fact('a', 'licence_number', 'TL-2000')],
        'licence_number',
      ),
    ).toEqual(['conflict']);
  });
});

describe('missing information', () => {
  const form = {
    id: 'a',
    kind: 'application_form' as const,
    segments: segmentsOf(
      'Company name: Marlowe',
      'Tax registration number:',
      'Contact phone: To be confirmed',
    ),
  };

  test('separates a field left blank, which is quoted, from one never mentioned', () => {
    const items = findMissing([form], [fact('a', 'company_name', 'Marlowe')]);
    const tax = items.find((item) => item.field === 'tax_number');
    expect(tax).toMatchObject({
      reason: 'left_blank',
      citation: { quote: 'Tax registration number:' },
    });
    expect(items.find((item) => item.field === 'contact_phone')?.detail).toContain(
      'To be confirmed',
    );
    expect(items.find((item) => item.field === 'licence_number')).toMatchObject({
      reason: 'not_stated',
      citation: null,
    });
    expect(items.some((item) => item.field === 'company_name')).toBe(false);
  });

  test('does not mistake a heading that ends in a colon for a blank', () => {
    const letter = {
      id: 'a',
      kind: 'other' as const,
      segments: segmentsOf('The terms are as follows:', 'We lend money.'),
    };
    expect(findMissing([letter], [])).toEqual([]);
  });
});

describe('hostile input stays cheap', () => {
  const within = (milliseconds: number, work: () => void) => {
    const started = performance.now();
    work();
    expect(performance.now() - started).toBeLessThan(milliseconds);
  };

  test('thousands of different values for one field', () => {
    const facts = Array.from({ length: 6_000 }, (_, index) =>
      fact(index % 2 ? 'a' : 'b', 'revenue', `EUR ${index + 1}`),
    );
    within(2_000, () => expect(verdictOf(facts, 'revenue')).toEqual(['conflict']));
  });

  test('hundreds of addresses in each of several documents', () => {
    const many = ['a', 'b', 'c', 'd'].flatMap((id) =>
      Array.from({ length: 500 }, (_, index) =>
        fact(id, 'registered_address', `${id}${index} ${'Long Winding Road '.repeat(20)}`),
      ),
    );
    const documents = ['a', 'b', 'c', 'd'].map((id) => ({ id, tag: id, name: id }));
    expect(compare(documents, many).rows[0]?.verdict).toBe('conflict');
  });

  test('a line of spaces after a label', () => {
    const spaces = ' '.repeat(100_000);
    const segments = segmentsOf(`Notes:${spaces}x`, `Revenue:${spaces}`);
    within(500, () =>
      expect(
        findMissing([{ id: 'a', kind: 'other', segments }], []).map((item) => item.field),
      ).toEqual(['revenue']),
    );
  });

  test('company names as long as a chapter', () => {
    const name = (letter: string) => `${letter.repeat(50_000)} Ltd`;
    within(500, () => expect(sameCompany(name('a'), name('b'))).toBe(false));
  });

  test('thousands of companies in one set', () => {
    const facts = Array.from({ length: 2_000 }, (_, index) =>
      fact(index % 2 ? 'a' : 'b', 'revenue', 'EUR 1', {
        // Each name appears once in both documents.
        entity: `${index >> 1} ${'x'.repeat(90)}`,
      }),
    );
    within(5_000, () => {
      const { subjects, assumptions } = compare(documents, facts);
      expect(subjects).toHaveLength(1_000);
      expect(assumptions.join()).toContain('too many to check for misspellings');
    });
  });
});

test('values their documents give no name to are never held against each other', () => {
  const unnamed = { ...UNNAMED, field: UNNAMED.id, category: 'other', valueType: 'text' } as const;
  const { rows } = compare(documents, [
    fact('a', 'company_name', 'Marlowe Ltd'),
    fact('b', 'company_name', 'Marlowe Ltd'),
    { ...fact('a', 'company_name', 'Banked since 2017'), ...unnamed, id: 'x1' },
    { ...fact('b', 'company_name', 'Specimen only'), ...unnamed, id: 'x2' },
  ]);
  expect(rows.filter((row) => row.verdict === 'conflict')).toEqual([]);
  expect(rows.filter((row) => row.field === UNNAMED.id)).toHaveLength(2);
});
