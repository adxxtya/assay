import type { ValueType } from '@assay/shared';

/** Longer than any clause worth listing. Keeps every later comparison cheap. */
const LONGEST_VALUE = 2_000;

/**
 * Turns a value as written into a form that can be compared. Returns null when
 * the text is not a valid value of its type, which rejects the claim.
 */
export function normalise(type: ValueType, value: string): string | null {
  if (value.length > LONGEST_VALUE) return null;
  switch (type) {
    case 'money': {
      const money = parseMoney(value);
      return money && `${money.currency ?? '?'} ${money.amount}`;
    }
    case 'number': {
      const amount = parseAmount(value);
      return amount && String(amount.amount);
    }
    case 'percent': {
      const match = /^\s*(-?\d+(?:[.,]\d+)?)\s*(?:%|per ?cent)/i.exec(value);
      return match?.[1] ? `${Number(match[1].replace(',', '.'))}%` : null;
    }
    case 'date':
      return parseDate(value)?.iso ?? null;
    case 'identifier':
      return value.toUpperCase().replace(/[^A-Z0-9+]/g, '') || null;
    case 'name':
      return normaliseName(value) || null;
    case 'address':
      return normaliseAddress(value) || null;
    case 'text':
      return plain(value) || null;
  }
}

const plain = (value: string) =>
  value
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}@%+]+/gu, ' ')
    .trim();

const NAME_WORDS: Record<string, string> = {
  limited: 'ltd',
  incorporated: 'inc',
  corporation: 'corp',
  company: 'co',
};

export function normaliseName(value: string): string {
  return plain(value.replace(/&/g, ' and ').replace(/\b(\p{L})\.(?=\p{L}\.)/gu, '$1'))
    .split(' ')
    .map((word) => NAME_WORDS[word] ?? word)
    .join(' ');
}

const ADDRESS_WORDS: Record<string, string> = {
  st: 'street',
  rd: 'road',
  ave: 'avenue',
  ln: 'lane',
  sq: 'square',
  co: 'county',
  apt: 'apartment',
};

function normaliseAddress(value: string): string {
  return plain(value)
    .split(' ')
    .map((word) => ADDRESS_WORDS[word] ?? word)
    .join(' ');
}

const SCALE: Record<string, number> = {
  k: 1e3,
  thousand: 1e3,
  m: 1e6,
  mn: 1e6,
  million: 1e6,
  bn: 1e9,
  b: 1e9,
  billion: 1e9,
};

const CURRENCIES: [RegExp, string][] = [
  [/€|\bEUR\b/i, 'EUR'],
  [/£|\bGBP\b/i, 'GBP'],
  [/₹|\bINR\b|\bRs\b/i, 'INR'],
  [/\bAED\b/i, 'AED'],
  [/\$|\bUSD\b/i, 'USD'],
];

interface Amount {
  amount: number;
  /** Half the last digit written: "4.6 million" is good to 50,000 either way. */
  tolerance: number;
}

export function parseAmount(value: string): Amount | null {
  const match =
    /(\d{1,3}(?:[, ]\d{2,3})+(?:\.\d+)?|\d+(?:\.\d+)?)\s*(thousand|million|billion|mn|bn|[kmb])?\b/i.exec(
      value,
    );
  if (!match?.[1]) return null;
  const digits = match[1].replace(/[, ]/g, '');
  const scale = SCALE[match[2]?.toLowerCase() ?? ''] ?? 1;
  const decimals = digits.split('.')[1]?.length ?? 0;
  const before = value.slice(0, match.index);
  const negative = /[-−(]\s*[^\d]*$/.test(before);
  const magnitude = Number((Number(digits) * scale).toPrecision(15));
  return {
    amount: negative ? -magnitude : magnitude,
    tolerance: scale > 1 ? (scale * 10 ** -decimals) / 2 : 0,
  };
}

export function parseMoney(value: string): (Amount & { currency: string | null }) | null {
  const amount = parseAmount(value);
  const currency = CURRENCIES.find(([pattern]) => pattern.test(value))?.[1] ?? null;
  return amount && { ...amount, currency };
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

/** Day-first for numeric dates; `ambiguous` says when that was a choice. */
export function parseDate(value: string): { iso: string; ambiguous: boolean } | null {
  const text = value.trim();
  let match = /\b(\d{4})-(\d{1,2})-(\d{1,2})\b/.exec(text);
  if (match) return calendarDate(match[1], match[2], match[3]);

  match = /\b(\d{1,2})(?:st|nd|rd|th)?\s+(?:of\s+)?([a-z]{3,9})\.?,?\s+(\d{4})\b/i.exec(text);
  if (match) return calendarDate(match[3], monthNumber(match[2]), match[1]);

  match = /\b([a-z]{3,9})\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})\b/i.exec(text);
  if (match) return calendarDate(match[3], monthNumber(match[1]), match[2]);

  match = /\b(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})\b/.exec(text);
  if (match) {
    const [, first, second, year] = match;
    if (Number(second) > 12) return calendarDate(year, first, second);
    return calendarDate(year, second, first, Number(first) <= 12 && first !== second);
  }
  return null;
}

const monthNumber = (name = '') => String(MONTHS.indexOf(name.slice(0, 3).toLowerCase()) + 1);

function calendarDate(year = '', month = '', day = '', ambiguous = false) {
  const iso = `${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`;
  const parsed = new Date(`${iso}T00:00:00Z`);
  // Rejects 31 February, which Date would otherwise roll into March.
  const real = !Number.isNaN(parsed.getTime()) && parsed.toISOString().startsWith(iso);
  return real ? { iso, ambiguous } : null;
}

export function normalisePeriod(period: string | null): string | null {
  const year = period?.match(/(?:19|20)\d{2}/)?.[0];
  return year ? `FY${year}` : null;
}
