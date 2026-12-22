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
    case 'percent':
      return readPercent(value);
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
  lakh: 1e5,
  lakhs: 1e5,
  m: 1e6,
  mn: 1e6,
  million: 1e6,
  cr: 1e7,
  crore: 1e7,
  crores: 1e7,
  b: 1e9,
  bn: 1e9,
  billion: 1e9,
  trillion: 1e12,
};
const SCALE_WORDS = Object.keys(SCALE)
  .sort((a, b) => b.length - a.length)
  .join('|');
/** A scale word straight after a figure, which changes what the figure means. */
export const LEADING_SCALE = new RegExp(`^\\s*(?:${SCALE_WORDS})\\b`, 'i');

const CURRENCIES: [RegExp, string][] = [
  [/€|\bEUR(?![a-z])/i, 'EUR'],
  [/£|\bGBP(?![a-z])/i, 'GBP'],
  [/₹|\bINR(?![a-z])|\bRs(?![a-z])/i, 'INR'],
  [/\bAED(?![a-z])/i, 'AED'],
  [/\$|\bUSD(?![a-z])/i, 'USD'],
];
const CURRENCY_BEFORE = /(?:\b(?:EUR|GBP|INR|AED|USD|Rs\.?)|US\$|[€£₹$])\s*$/i;

interface Amount {
  amount: number;
  /** Half the last digit written: "4.6 million" is good to 50,000 either way. */
  tolerance: number;
}

const FIGURE = new RegExp(
  `(${[
    // 1.250.000 and 1.250.000,00 and 1.250,00
    String.raw`\d{1,3}(?:\.\d{3}){2,}(?:,\d+)?`,
    String.raw`\d{1,3}(?:\.\d{3})+,\d{1,2}(?!\d)`,
    // 1,250,000.00 and 12,34,567 and 1 250 000
    String.raw`\d{1,3}(?:[, ]\d{2,3})*[, ]\d{3}(?:\.\d+)?(?![\d])`,
    // 1250,50
    String.raw`\d+,\d{1,2}(?!\d)`,
    String.raw`\d+(?:\.\d+)?`,
  ].join('|')})\\s*(${SCALE_WORDS})?\\b`,
  'i',
);

function readDigits(text: string): string {
  const continental = /\.\d{3}[.,]/.test(text) || /^\d+,\d{1,2}$/.test(text);
  return continental ? text.replace(/\./g, '').replace(',', '.') : text.replace(/[, ]/g, '');
}

/**
 * A minus sign touches its figure; "Revenue - EUR 5" is a dash. Brackets mean a
 * loss, except in "five million euros (EUR 5,000,000)", where they repeat it.
 */
export function isNegative(before: string): boolean {
  const text = before.replace(CURRENCY_BEFORE, '');
  return SIGN.test(text) || (/\(\s*$/.test(text) && !SPELLED_OUT.test(text));
}

/** A minus sign, as opposed to the hyphen in "TL-2024" or "5-7". */
const SIGN = /(?:^|[\s:(|])[-−]$/;
const RANGE = /\d\s*%?\s*[-–—−]\s*$/;
const NUMBER_WORD =
  'one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|thousand|lakhs?|million|crores?|billion';
/** Nothing but the amount in words: "year one (420,000)" and "one-off items (420,000)" are losses. */
const SPELLED_OUT = new RegExp(
  `(?:^|[:\\s])(?:${NUMBER_WORD})(?:[\\s-]+(?:and\\s+)?(?:${NUMBER_WORD}))+(?:\\s+(?:euros?|pounds?(?: sterling)?|(?:us )?dollars?|rupees|dirhams))?\\s*\\(\\s*$`,
  'i',
);

/** Whether the text just before a figure makes it the end of a range, or below zero. */
export const isSignedOrRange = (before: string): boolean => SIGN.test(before) || RANGE.test(before);

/** "5-7%", "5% - 7%", "EUR 5 - EUR 7". In "5  -7" the dash is the next column's minus sign. */
export const startsRange = (after: string): boolean =>
  /^(?:\s*%)?(?:[-–—−]\s*|\s+[-–—−]\s+)(?:[a-z]{2,3}\s*|[€£₹$]\s*)?\d/i.test(after);

function readPercent(value: string): string | null {
  const rates = new Set<number>();
  for (const match of value.matchAll(/(?<![\d.,])(\d+(?:[.,]\d+)?)\s*(?:%|per ?cent)/gi)) {
    const before = value.slice(0, match.index);
    // "5-7%" is not a rate, and "(5%)" could be a loss or an aside.
    if (RANGE.test(before) || before.trim() === '(') return null;
    const rate = Number(match[1]?.replace(',', '.'));
    rates.add(SIGN.test(before) ? -rate : rate);
  }
  // "2% above base, now 5%" states two rates, and picking one would be a guess.
  return rates.size === 1 ? `${[...rates][0]}%` : null;
}

export function parseAmount(value: string): Amount | null {
  const match = FIGURE.exec(value);
  if (!match?.[1]) return null;
  const before = value.slice(0, match.index);
  // "PO-7790" is a reference with digits in it, not an amount.
  if (/\p{L}[-/]?$/u.test(before.replace(CURRENCY_BEFORE, ''))) return null;
  const digits = readDigits(match[1]);
  const scale = SCALE[match[2]?.toLowerCase() ?? ''] ?? 1;
  const decimals = digits.split('.')[1]?.length ?? 0;
  const magnitude = Number((Number(digits) * scale).toPrecision(15));
  return {
    amount: isNegative(before) ? -magnitude : magnitude,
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

  match = /\b(\d{1,2})(?:st|nd|rd|th)?[\s-]+(?:of\s+)?([a-z]{3,9})\.?,?[\s-]+(\d{4})\b/i.exec(text);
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

/** Values that belong to a year. A licence number or an address does not. */
export const hasPeriod = (type: ValueType): boolean =>
  type === 'money' || type === 'number' || type === 'percent';

/** The currency a document uses, when it only ever names one. */
export function onlyCurrency(lines: string[]): string | null {
  const text = lines.join('\n');
  const named = CURRENCIES.filter(([pattern]) => pattern.test(text));
  return named.length === 1 ? (named[0]?.[1] ?? null) : null;
}

export function normalisePeriod(period: string | null): string | null {
  const year = period?.match(/(?:19|20)\d{2}/)?.[0];
  return year ? `FY${year}` : null;
}
