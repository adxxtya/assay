import * as fc from 'fast-check';
import { describe, expect, test } from 'vitest';
import { type Claim, locateQuote, verify } from '../src/facts/verify.ts';
import { segmentsOf } from './helpers.ts';

const lines = segmentsOf(
  'Company name: Marlowe & Finch Trading Limited',
  'Annual revenue (FY2025) passing through',
  'the account was EUR 4.6 million, down from 12,345,678.',
  'Net profit: (EUR 420,000)',
  'Expiry date: 31 February 2027',
);

const honest: Claim = {
  field: 'revenue',
  label: 'Annual revenue',
  type: 'money',
  value: 'EUR 4.6 million',
  period: 'FY2025',
  entity: null,
  segment: 1,
  quote: 'Annual revenue (FY2025) passing through the account was EUR 4.6 million',
};

const failures = (change: Partial<Claim>) =>
  verify({ ...honest, ...change }, 'doc', lines)
    .checks.filter((check) => !check.passed)
    .map((check) => check.id);

describe('a supported claim', () => {
  test('passes every check and is cited across both lines it spans', () => {
    const { checks, citation } = verify(honest, 'doc', lines);
    expect(checks.every((check) => check.passed)).toBe(true);
    expect(citation).toMatchObject({ segmentStart: 1, segmentEnd: 2, locator: 'lines 2–3' });
  });

  test('is quoted in the words of the document, not of the model', () => {
    const shouting = { ...honest, quote: honest.quote.toUpperCase() };
    expect(verify(shouting, 'doc', lines).citation?.quote).toBe(honest.quote);
  });
});

describe('an unsupported claim is refused by the check that should catch it', () => {
  test.each<[string, Partial<Claim>, string]>([
    ['a line that does not exist', { segment: 40 }, 'source_exists'],
    [
      'words the document does not contain',
      { quote: 'Annual revenue was EUR 4.6 million' },
      'quote_verbatim',
    ],
    ['a real quote cited to the wrong line', { segment: 0 }, 'quote_verbatim'],
    ['a figure that is not in its quote', { value: 'EUR 9.9 million' }, 'value_in_quote'],
    ['a figure with its scale cut off', { value: 'EUR 4.6' }, 'value_in_quote'],
    ['a label that is not in the quote', { label: 'Turnover' }, 'label_in_quote'],
    ['a period the document never mentions', { period: 'FY2031' }, 'period_in_source'],
    ['a company the document never mentions', { entity: 'Brindle Foods Ltd' }, 'entity_in_source'],
  ])('%s', (_name, change, expected) => {
    expect(failures(change)).toContain(expected);
  });

  test('a loss reported as a profit', () => {
    const loss = {
      field: 'net_profit',
      label: 'Net profit',
      segment: 3,
      quote: 'Net profit: (EUR 420,000)',
      period: null,
    };
    expect(failures({ ...loss, value: 'EUR 420,000' })).toEqual(['value_in_quote']);
    expect(failures({ ...loss, value: '(EUR 420,000)' })).toEqual([]);
  });

  test('part of a longer number', () => {
    const quote = 'down from 12,345,678.';
    const partial = {
      label: null,
      segment: 2,
      period: null,
      quote: `the account was EUR 4.6 million, ${quote}`,
    };
    for (const value of ['345,678', '12,345', '345']) {
      expect(failures({ ...partial, value }), value).toContain('value_in_quote');
    }
    expect(failures({ ...partial, value: '12,345,678' })).toEqual([]);
  });

  test.each([
    ['Annual revenue was EUR 4.6 million last year.', 'EUR 4.6', 'revenue', 'money'],
    ['Annual revenue was EUR 12,345,678.', 'EUR 12,345', 'revenue', 'money'],
    ['Annual revenue was EUR 4850000.', 'EUR 485', 'revenue', 'money'],
    ['Licence number: TL-2024-08871', 'TL-2024-088', 'licence_number', 'identifier'],
    ['Licence number: TL-2024-08871', 'TL-2024', 'licence_number', 'identifier'],
  ] as const)('a quote that stops early to hide the rest: %s as %s', (line, value, field, type) => {
    const quote = line.slice(0, line.indexOf(value) + value.length);
    const claim = { ...honest, field, type, value, quote, label: null, period: null, segment: 0 };
    const { checks } = verify(claim, 'doc', segmentsOf(line));
    expect(checks.filter((check) => !check.passed).map((check) => check.id)).toEqual([
      'value_in_quote',
    ]);
  });

  test('a quote that starts late to hide the rest', () => {
    const claim = { ...honest, label: null, period: null, segment: 0 };
    const checked = (line: string, change: Partial<Claim>) =>
      verify({ ...claim, ...change }, 'doc', segmentsOf(line)).citation;
    expect(
      checked('Interest rate: 15.75%', {
        field: 'interest_rate',
        type: 'percent',
        value: '5.75%',
        quote: '5.75%',
      }),
    ).toBeNull();
    expect(
      checked('(EUR 420,000) Net profit', {
        field: 'net_profit',
        value: 'EUR 420,000',
        quote: 'EUR 420,000) Net profit',
      }),
    ).toBeNull();
  });

  test.each([
    ['5%', '5%-7%', false],
    ['7%', '5%-7%', false],
    ['5%', '5% - 7%', false],
    ['7%', '5% – 7%', false],
    ['5%', '(5%)', false],
    ['5%', '5% -7%', true],
    ['EUR 5', 'EUR 5 - EUR 7 million', false],
    ['EUR 420,000', 'EUR 420,000  -390,000', true],
  ])('a range or a sign beside the value: %s in "%s"', (value, text, supported) => {
    const line = `Stated: ${text}`;
    const percent = value.endsWith('%');
    const claim = {
      ...honest,
      field: percent ? 'interest_rate' : 'revenue',
      type: percent ? ('percent' as const) : ('money' as const),
      value,
      quote: line.slice(0, line.indexOf(value) + value.length),
      label: null,
      period: null,
      segment: 0,
    };
    expect(verify(claim, 'doc', segmentsOf(line)).citation !== null).toBe(supported);
  });

  test('a value filed under a field its label does not name', () => {
    const claim = {
      ...honest,
      label: 'Cost of sales',
      value: 'EUR 2,000,000',
      quote: 'Cost of sales: EUR 2,000,000',
      period: null,
      segment: 0,
    };
    const { checks } = verify(claim, 'doc', segmentsOf(claim.quote));
    expect(checks.find((check) => check.id === 'label_in_quote')?.passed).toBe(false);
  });

  test('a value filed under a field its own label contradicts', () => {
    expect(failures({ field: 'net_profit' })).toEqual(['label_in_quote']);
  });

  test('a date that is not on the calendar', () => {
    const date = {
      field: 'licence_expiry',
      label: 'Expiry date',
      type: 'date' as const,
      value: '31 February 2027',
      segment: 4,
      quote: 'Expiry date: 31 February 2027',
      period: null,
    };
    expect(failures(date)).toEqual(['type_valid']);
  });

  test('nothing at all', () => {
    expect(failures({ quote: '', value: '' })).toEqual(
      expect.arrayContaining(['quote_verbatim', 'value_in_quote', 'type_valid']),
    );
  });
});

describe('highlighting', () => {
  const word = fc.stringMatching(/^[A-Za-zÀ-ÿİ0-9,.&]{1,8}$/);
  const line = fc.array(word, { minLength: 1, maxLength: 6 }).map((words) => words.join('  '));

  test('the highlighted characters always are the quote, whatever the text', async () => {
    await fc.assert(
      fc.property(
        fc.array(line, { minLength: 1, maxLength: 4 }),
        fc.nat(),
        fc.nat(),
        (text, a, b) => {
          const segments = segmentsOf(...text);
          const words = text.flatMap((value) => value.split(/\s+/));
          const firstLine = text[0]?.split(/\s+/).length ?? 1;
          const from = a % firstLine;
          const to = from + (b % (words.length - from)) + 1;
          const quote = words.slice(from, to).join(' ');
          const found = locateQuote(quote, segments);
          const highlighted = found?.spans
            .map((span) => segments[span.ordinal]?.text.slice(span.start, span.end))
            .join(' ')
            .split(/\s+/)
            .join(' ');
          expect(highlighted?.trim().toLowerCase()).toBe(quote.toLowerCase());
        },
      ),
    );
  });
});

test('a quote may run over six lines and no more', () => {
  const lines = segmentsOf(...'a b c d e f g'.split(' '));
  const claim = {
    field: 'custom_x',
    label: null,
    type: 'text' as const,
    period: null,
    entity: null,
    segment: 0,
  };
  expect(
    verify({ ...claim, value: 'a', quote: 'a b c d e f' }, 'd', lines).citation,
  ).not.toBeNull();
  expect(verify({ ...claim, value: 'a', quote: 'a b c d e f g' }, 'd', lines).citation).toBeNull();
});

test('the value has to end inside the quote', () => {
  const line = segmentsOf('Revenue: EUR 5');
  const claim = { ...honest, label: 'Revenue', period: null, segment: 0 };
  expect(verify({ ...claim, value: 'EUR 5', quote: 'Revenue' }, 'd', line).citation).toBeNull();
});

test('a scale wrapped onto the next line still belongs to the figure', () => {
  const wrapped = segmentsOf('Revenue: EUR 4', 'million in total');
  const claim = { ...honest, label: 'Revenue', period: null, segment: 0 };
  const found = verify({ ...claim, value: 'EUR 4', quote: 'Revenue: EUR 4' }, 'd', wrapped);
  expect(found.citation).toBeNull();
});
