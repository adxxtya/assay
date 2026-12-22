import type { Fact } from '@assay/shared';
import { normaliseName, parseMoney } from './normalise.ts';

export type Agreement = 'same' | 'equivalent' | 'different';

export interface Judgement {
  agreement: Agreement;
  note: string | null;
}

/** Decides whether two values say the same thing. No model is involved. */
export function compareValues(a: Fact, b: Fact): Judgement {
  if (a.value.trim() === b.value.trim()) return { agreement: 'same', note: null };
  if (a.valueType === 'money' && b.valueType === 'money') return compareMoney(a, b);
  if (a.normalized === b.normalized) {
    return { agreement: 'equivalent', note: 'Written differently, same value.' };
  }
  if (a.valueType === 'date') return { agreement: 'different', note: daysApart(a, b) };
  if (a.valueType === 'percent') {
    const gap = Math.abs(Number.parseFloat(a.normalized) - Number.parseFloat(b.normalized));
    return { agreement: 'different', note: `${Number(gap.toFixed(4))} percentage points apart.` };
  }
  if (a.valueType === 'identifier') return { agreement: 'different', note: identifierNote(a, b) };
  if (a.valueType === 'address' && isShorterForm(a.normalized, b.normalized)) {
    return { agreement: 'equivalent', note: 'One address is less complete than the other.' };
  }
  return { agreement: 'different', note: wordNote(a.normalized, b.normalized) };
}

function compareMoney(a: Fact, b: Fact): Judgement {
  const left = parseMoney(a.value);
  const right = parseMoney(b.value);
  if (!left || !right) return { agreement: 'different', note: null };
  if (left.currency && right.currency && left.currency !== right.currency) {
    return {
      agreement: 'different',
      note: `Different currencies: ${left.currency} and ${right.currency}.`,
    };
  }
  const gap = Math.abs(left.amount - right.amount);
  if (gap === 0) return { agreement: 'equivalent', note: 'Written differently, same value.' };
  if (gap <= Math.max(left.tolerance, right.tolerance)) {
    return { agreement: 'equivalent', note: 'Agrees once the rounded figure is allowed for.' };
  }
  const base = Math.max(Math.abs(left.amount), Math.abs(right.amount));
  const share = ((gap / base) * 100).toFixed(1);
  const currency = left.currency ?? right.currency;
  return {
    agreement: 'different',
    note: `${currency ? `${currency} ` : ''}${gap.toLocaleString('en-GB')} apart (${share}%).`,
  };
}

function daysApart(a: Fact, b: Fact): string {
  const days = Math.abs(Date.parse(a.normalized) - Date.parse(b.normalized)) / 86_400_000;
  return `${days.toLocaleString('en-GB')} ${days === 1 ? 'day' : 'days'} apart.`;
}

function identifierNote(a: Fact, b: Fact): string {
  const sorted = (text: string) => [...text].sort().join('');
  if (sorted(a.normalized) === sorted(b.normalized)) return 'Same characters in a different order.';
  if (a.normalized.length !== b.normalized.length) return 'The lengths differ.';
  const count = [...a.normalized].filter((character, i) => character !== b.normalized[i]).length;
  return `${count} ${count === 1 ? 'character differs' : 'characters differ'}.`;
}

function isShorterForm(a: string, b: string): boolean {
  const [short = [], long = []] = [a.split(' '), b.split(' ')].sort((x, y) => x.length - y.length);
  const numbers = (words: string[]) => words.filter((word) => /^\d+$/.test(word)).join();
  return (
    short.length >= 3 &&
    short.every((word) => long.includes(word)) &&
    numbers(short) === numbers(long)
  );
}

function wordNote(a: string, b: string): string | null {
  const left = a.split(' ');
  const right = b.split(' ');
  const onlyLeft = left.filter((word) => !right.includes(word));
  const onlyRight = right.filter((word) => !left.includes(word));
  if (onlyLeft.length + onlyRight.length > 4) return null;
  if (onlyLeft.length > 0 && onlyRight.length > 0) {
    return `“${onlyLeft.join(' ')}” against “${onlyRight.join(' ')}”.`;
  }
  // Names are compared with "&" written out.
  const extra = [...onlyLeft, ...onlyRight].join(' ').replace(/^and$/, 'and” or “&');
  return extra ? `Only one has “${extra}”.` : 'Same words in a different order.';
}

const LEGAL_WORDS = new Set([
  'ltd',
  'inc',
  'corp',
  'co',
  'plc',
  'llc',
  'dac',
  'llp',
  'lp',
  'and',
  'the',
  'pvt',
  'private',
]);

const coreWords = (name: string) =>
  normaliseName(name)
    .split(' ')
    .filter((word) => !LEGAL_WORDS.has(word));

/** Comparing letter by letter costs length squared, and no real name is longer than this. */
const LONGEST_NAME = 120;

/** Close enough to be one company whose name was written two ways. */
export function sameCompany(a: string, b: string): boolean {
  const left = coreWords(a);
  const right = coreWords(b);
  if (left.length === 0 || right.length === 0) return normaliseName(a) === normaliseName(b);
  const shared = left.filter((word) => right.includes(word)).length;
  if (shared / new Set([...left, ...right]).size >= 0.6) return true;
  const [x, y] = [left.join(' '), right.join(' ')];
  if (Math.max(x.length, y.length) > LONGEST_NAME) return false;
  return 1 - editDistance(x, y) / Math.max(x.length, y.length) >= 0.85;
}

function editDistance(a: string, b: string): number {
  let previous = Array.from({ length: b.length + 1 }, (_, index) => index);
  for (let i = 1; i <= a.length; i++) {
    const current = [i];
    for (let j = 1; j <= b.length; j++) {
      current[j] = Math.min(
        (previous[j] ?? 0) + 1,
        (current[j - 1] ?? 0) + 1,
        (previous[j - 1] ?? 0) + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
    }
    previous = current;
  }
  return previous[b.length] ?? 0;
}
