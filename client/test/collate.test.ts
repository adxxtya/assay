import type { Fact, ValueType } from '@assay/shared';
import { expect, test } from 'vitest';
import { collate, groupValues, toScale } from '../src/lib/collate.ts';
import { paint } from '../src/lib/marks.ts';

const fact = (value: string, normalized: string, valueType: ValueType = 'name') =>
  ({ value, normalized, valueType }) as Fact;

/** Rings what differs and marks a gap, as the page does. */
const drawn = (own: Fact, ...others: Fact[]) =>
  collate(
    own,
    others.map((other) => other.normalized),
  )
    .map((piece) => `${piece.gap ? '^' : ''}${piece.differs ? `[${piece.text}]` : piece.text}`)
    .join('');

test('swapped digits are ringed in both codes', () => {
  const form = fact('TL-2024-08871', 'TL202408871', 'identifier');
  const licence = fact('TL-2024-08817', 'TL202408817', 'identifier');
  expect(drawn(form, licence)).toBe('TL-2024-088[71]');
  expect(drawn(licence, form)).toBe('TL-2024-088[17]');
});

test('codes of different lengths show the extra character', () => {
  const long = fact('IE 6044177', 'IE6044177', 'identifier');
  expect(drawn(long, fact('IE 604417', 'IE604417', 'identifier'))).toMatch(/^IE 60441\[?7/);
});

test('only what the server counts as different is ringed', () => {
  const full = fact('Marlowe & Finch Trading Limited', 'marlowe and finch trading ltd');
  const short = fact('Marlowe Finch Trading Ltd', 'marlowe finch trading ltd');
  expect(drawn(full, short)).toBe('Marlowe [&] Finch Trading Limited');
  expect(drawn(short, full)).toBe('Marlowe ^Finch Trading Ltd');
});

test('a value alone, or one that cannot be lined up, is left as it is', () => {
  const alone = fact('14 Quay St., Galway', '14 quay street galway', 'address');
  expect(drawn(alone, alone)).toBe('14 Quay St., Galway');
  expect(drawn(fact('U.S. Steel', 'us steel corp'), fact('Steel', 'steel'))).toBe('U.S. Steel');
});

test('equal values are grouped, and amounts are placed on one scale', () => {
  const money = (value: string, normalized: string) => fact(value, normalized, 'money');
  const groups = groupValues([
    money('EUR 4,850,000', 'EUR 4850000'),
    money('EUR 4.6 million', 'EUR 4600000'),
    money('4,600,000', 'EUR 4600000'),
    money('EUR 4,580,000', 'EUR 4580000'),
  ]);
  expect(groups.map((group) => group.length)).toEqual([2, 1, 1]);
  const scale = toScale(groups);
  expect(scale?.span).toBe('EUR 270,000 from lowest to highest');
  expect(scale?.points.map(({ at }) => at.toFixed(2))).toEqual(['0.00', '0.07', '1.00']);
  // Two values have nothing between them, and two currencies share no scale.
  expect(toScale(groups.slice(0, 2))).toBeNull();
  expect(toScale([...groups, [money('USD 5', 'USD 5')]])).toBeNull();
  const dates = ['2026-02-28', '2026-03-01', '2027-02-28'].map((day) => [fact(day, day, 'date')]);
  expect(toScale(dates)?.span).toBe('365 days from earliest to latest');
});

test('a conflict is painted over an ordinary quote', () => {
  const marks = [
    { start: 0, end: 8, conflict: false },
    { start: 4, end: 6, conflict: true },
  ];
  expect(paint('Revenue: 5', marks).map(({ text, tone }) => [text, tone])).toEqual([
    ['Reve', 'quoted'],
    ['nu', 'conflict'],
    ['e:', 'quoted'],
    [' 5', null],
  ]);
});
