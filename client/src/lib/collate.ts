import type { Fact } from '@assay/shared';

/** Lays the values for one field against each other, to show where they part. */

export interface Piece {
  text: string;
  /** Not the same in some other document. */
  differs: boolean;
  /** Another document has something here that this one leaves out. */
  gap: boolean;
}

/** Values the server found to mean the same thing, largest group first. */
export function groupValues(facts: Fact[]): Fact[][] {
  return [...Map.groupBy(facts, (fact) => fact.normalized).values()].sort(
    (a, b) => b.length - a.length,
  );
}

const MAX_CELLS = 250_000;

interface Difference {
  extra: Set<number>;
  gaps: Set<number>;
}

/** What is in `a` but not `b`, and the places in `a` where `b` has more. */
function difference(a: string[], b: string[]): Difference {
  const extra = new Set<number>();
  const gaps = new Set<number>();
  if (a.length * b.length > MAX_CELLS) return { extra, gaps };
  // Longest common run, worked out from the end so it can be walked from the start.
  const common = Array.from({ length: a.length + 1 }, () => new Uint16Array(b.length + 1));
  const at = (i: number, j: number) => common[i]?.[j] ?? 0;
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) {
      const row = common[i] as Uint16Array;
      row[j] = a[i] === b[j] ? at(i + 1, j + 1) + 1 : Math.max(at(i + 1, j), at(i, j + 1));
    }
  }
  let [i, j] = [0, 0];
  while (i < a.length || j < b.length) {
    const start = i;
    let more = false;
    while ((i < a.length || j < b.length) && a[i] !== b[j]) {
      if (i < a.length && (j >= b.length || at(i + 1, j) >= at(i, j + 1))) extra.add(i++);
      else {
        more = true;
        j++;
      }
    }
    if (more && i === start) gaps.add(i);
    i++;
    j++;
  }
  return { extra, gaps };
}

/** Codes of one length are compared place by place: swapped digits are two differences. */
const samePlaces = (a: string[], b: string[]): Difference => ({
  extra: new Set(a.flatMap((character, index) => (character === b[index] ? [] : [index]))),
  gaps: new Set(),
});

function against(own: string[], others: string[][], code: boolean): Difference {
  const all = others.map((other) =>
    code && other.length === own.length ? samePlaces(own, other) : difference(own, other),
  );
  return {
    extra: new Set(all.flatMap(({ extra }) => [...extra])),
    gaps: new Set(all.flatMap(({ gaps }) => [...gaps])),
  };
}

/** Joins neighbours that are drawn alike. */
function merge(pieces: Piece[]): Piece[] {
  const done: Piece[] = [];
  for (const piece of pieces) {
    const last = done.at(-1);
    if (last && last.differs === piece.differs && !piece.gap) {
      done[done.length - 1] = { ...last, text: last.text + piece.text };
    } else done.push(piece);
  }
  return done;
}

/**
 * Splits a value as printed into what other documents share and what they do
 * not. The comparison uses the server's own reading, so "Limited" against "Ltd"
 * is not pointed at when the server says they mean the same.
 */
export function collate(fact: Fact, normalizedOthers: string[]): Piece[] {
  const { value, normalized, valueType } = fact;
  const whole = [{ text: value, differs: false, gap: false }];
  const others = normalizedOthers.filter((other) => other !== normalized);
  // Amounts and dates differ as wholes, and may be written in different ways.
  if (others.length === 0 || !['name', 'address', 'identifier', 'text'].includes(valueType))
    return whole;

  if (valueType === 'identifier') {
    const own = [...normalized];
    const { extra } = against(
      own,
      others.map((other) => [...other]),
      true,
    );
    let place = 0;
    return merge(
      [...value].map((text) => {
        const counted = text.toUpperCase() === own[place];
        return { text, differs: counted && extra.has(place++), gap: false };
      }),
    );
  }

  const words = value.split(/(\s+)/);
  const own = normalized.split(' ');
  // Without one reading for each printed word there is no telling which is which.
  if (words.length !== own.length * 2 - 1) return whole;
  const { extra, gaps } = against(
    own,
    others.map((other) => other.split(' ')),
    false,
  );
  return merge(
    words.map((text, index) => ({
      text,
      differs: index % 2 === 0 && extra.has(index / 2),
      gap: index % 2 === 0 && gaps.has(index / 2),
    })),
  );
}

export interface Scale {
  /** Where each group falls between the lowest and highest, from 0 to 1. */
  points: { facts: Fact[]; at: number }[];
  /** How far apart the ends are, in words. */
  span: string;
}

/** The number a fact stands for, and its unit. Dates are counted in days. */
export function amountOf(fact: Fact): { amount: number; unit: string } | null {
  if (fact.valueType === 'date') {
    return { amount: Date.parse(fact.normalized) / 86_400_000, unit: 'days' };
  }
  const [unit = '', amount] =
    fact.valueType === 'money' ? fact.normalized.split(' ') : ['', fact.normalized];
  if (!['money', 'number', 'percent'].includes(fact.valueType) || unit === '?') return null;
  const read = Number.parseFloat(amount ?? '');
  return Number.isFinite(read) ? { amount: read, unit } : null;
}

/** Null when there is nothing to place between two ends, or the values are not amounts in one unit. */
export function toScale(groups: Fact[][]): Scale | null {
  if (groups.length < 3) return null;
  const read = groups.map((facts) => (facts[0] ? amountOf(facts[0]) : null));
  const amounts = read.flatMap((entry) => (entry ? [entry] : []));
  if (amounts.length !== groups.length || new Set(amounts.map(({ unit }) => unit)).size !== 1)
    return null;
  const low = Math.min(...amounts.map(({ amount }) => amount));
  const range = Math.max(...amounts.map(({ amount }) => amount)) - low;
  if (range === 0) return null;
  const unit = amounts[0]?.unit;
  const size = Number(range.toFixed(2)).toLocaleString('en-GB');
  return {
    points: groups
      .map((facts, index) => ({ facts, at: ((amounts[index]?.amount ?? low) - low) / range }))
      .sort((a, b) => a.at - b.at),
    span:
      unit === 'days'
        ? `${size} days from earliest to latest`
        : `${`${unit} ${size}`.trim()} from lowest to highest`,
  };
}
