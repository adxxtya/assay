import type { ComparisonRow, Fact, Subject, Verdict } from '@assay/shared';
import { compareValues, sameCompany } from './agree.ts';
import { CATALOGUE, mayRepeat, UNNAMED } from './catalogue.ts';
import { hasPeriod, normaliseName, parseDate } from './normalise.ts';

export interface ComparableDocument {
  id: string;
  tag: string;
  name: string;
}

export interface Comparison {
  subjects: Subject[];
  rows: ComparisonRow[];
  assumptions: string[];
}

/** One company as one document describes it. */
interface Holder {
  documentId: string;
  name: string | null;
  /** The name with case, punctuation and "Limited" or "Ltd" evened out. */
  key: string | null;
  facts: Fact[];
}

/** Spelling is compared pair by pair, which is only affordable for a realistic number of names. */
const MAX_FUZZY_NAMES = 60;

/** Fields that identify a company whatever its name is spelled like. */
const SHARED_KEYS = new Set(['registration_number', 'tax_number']);

/**
 * Lines up facts from every document. Documents are first grouped by the
 * company they describe: two different companies having different revenue is a
 * comparison, while one company having two revenues is a discrepancy.
 */
export function compare(documents: ComparableDocument[], facts: Fact[]): Comparison {
  const assumptions: string[] = [];
  const groups = groupHolders(documents, facts, assumptions);
  const subjects: Subject[] = [];
  const rows: ComparisonRow[] = [];

  groups.forEach((holders, index) => {
    const id = `s${index + 1}`;
    const documentIds = documents
      .map((document) => document.id)
      .filter((documentId) => holders.some((holder) => holder.documentId === documentId));
    const fallback =
      documents.find((document) => document.id === documentIds[0])?.name ?? 'Unnamed';
    const name = holders.find((holder) => holder.name)?.name ?? fallback;
    subjects.push({ id, name, documentIds });
    const own = holders.flatMap((holder) => holder.facts);
    rows.push(...rowsFor(id, name, documentIds, own, documents, assumptions));
  });

  if (subjects.length > 1) {
    assumptions.push(
      `These documents describe ${subjects.length} different companies or people. Differences between them are shown side by side and are not counted as discrepancies.`,
    );
  }
  noteFormats(documents, facts, assumptions);
  return { subjects, rows, assumptions };
}

function groupHolders(
  documents: ComparableDocument[],
  facts: Fact[],
  assumptions: string[],
): Holder[][] {
  const holders = documents.flatMap((document): Holder[] => {
    const own = facts.filter((fact) => fact.citation.documentId === document.id);
    const byEntity = Map.groupBy(own, (fact) => (fact.entity ? normaliseName(fact.entity) : ''));
    if (byEntity.size === 0) {
      return [{ documentId: document.id, name: null, key: null, facts: [] }];
    }
    return [...byEntity.values()].map((group) => {
      const name =
        group[0]?.entity ??
        group.find((fact) => fact.field === 'company_name')?.value ??
        group.find((fact) => fact.field === 'applicant')?.value ??
        null;
      return { documentId: document.id, name, key: name && normaliseName(name), facts: group };
    });
  });

  const groups: Holder[][] = [];
  const named = holders.filter((holder) => holder.name !== null);
  const fuzzy = named.length <= MAX_FUZZY_NAMES;
  if (!fuzzy) {
    assumptions.push(
      `These documents mention ${named.length} companies, too many to check for misspellings. Only matching names were treated as the same company.`,
    );
  }
  for (const holder of named) {
    const matching = groups.filter((group) =>
      group.some((other) => isSameSubject(holder, other, fuzzy)),
    );
    const merged = [...matching.flat(), holder];
    for (const group of matching) groups.splice(groups.indexOf(group), 1);
    groups.push(merged);
  }

  const unnamed = holders.filter((holder) => holder.name === null);
  if (groups.length === 0) return groupUnnamed(unnamed, assumptions);
  const only = groups.length === 1 ? groups[0] : undefined;
  for (const holder of unnamed) {
    if (only) {
      only.push(holder);
      if (holder.facts.length > 0) {
        assumptions.push(
          `${label(documents, holder.documentId)} does not name a company. It was taken to be about ${only[0]?.name}.`,
        );
      }
    } else if (holder.facts.length > 0) groups.push([holder]);
  }
  return groups;
}

/** With no company to go by, documents belong together unless they name different people. */
function groupUnnamed(holders: Holder[], assumptions: string[]): Holder[][] {
  const groups: Holder[][] = [];
  for (const holder of holders) {
    const group = groups.find((members) =>
      members.every((member) => !describesSomeoneElse(holder, member)),
    );
    if (group) group.push(holder);
    else groups.push([holder]);
  }
  if (groups.some((group) => group.filter((holder) => holder.facts.length > 0).length > 1)) {
    assumptions.push(
      groups.length === 1
        ? 'No document names a company, so all of them were taken to be about the same one.'
        : 'No document names a company. Those that give different contact details were taken to be about different people.',
    );
  }
  return groups;
}

function describesSomeoneElse(a: Holder, b: Holder): boolean {
  const emails = (holder: Holder) =>
    holder.facts.filter((fact) => fact.field === 'contact_email').map((fact) => fact.normalized);
  const [left, right] = [emails(a), emails(b)];
  return left.length > 0 && right.length > 0 && !left.some((email) => right.includes(email));
}

function isSameSubject(a: Holder, b: Holder, fuzzy: boolean): boolean {
  if (a.key !== null && a.key === b.key) return true;
  if (fuzzy && a.name && b.name && sameCompany(a.name, b.name)) return true;
  return a.facts.some(
    (fact) =>
      SHARED_KEYS.has(fact.field) &&
      b.facts.some((other) => other.field === fact.field && other.normalized === fact.normalized),
  );
}

function rowsFor(
  subjectId: string,
  subjectName: string,
  documentIds: string[],
  facts: Fact[],
  documents: ComparableDocument[],
  assumptions: string[],
): ComparisonRow[] {
  const comparable = facts.filter((fact) => fact.category !== 'obligation');
  const latest = latestPeriods(comparable);
  const groups = Map.groupBy(comparable, (fact) => {
    // Two values without a name are not two values for the same thing.
    if (fact.field === UNNAMED.id) return `${fact.field}|${fact.id}`;
    const assumed = fact.period ?? latest.get(fact.field) ?? null;
    if (hasPeriod(fact.valueType) && !fact.period && assumed) {
      assumptions.push(
        `${label(documents, fact.citation.documentId)} gives no period for ${fact.label.toLowerCase()} of ${subjectName}. It was compared with ${assumed}.`,
      );
    }
    return `${fact.field}|${hasPeriod(fact.valueType) ? (assumed ?? '') : ''}`;
  });

  return [...groups.entries()]
    .map(([key, group]): ComparisonRow => {
      const [first] = group as [Fact, ...Fact[]];
      return {
        key: `${subjectId}|${key}`,
        subjectId,
        field: first.field,
        label: first.label,
        category: first.category,
        valueType: first.valueType,
        period: key.split('|')[1] || null,
        ...judge(group, documents),
        cells: documentIds.map((documentId) => ({
          documentId,
          factIds: group
            .filter((fact) => fact.citation.documentId === documentId)
            .map((fact) => fact.id),
        })),
      };
    })
    .sort((a, b) => order(a) - order(b) || (b.period ?? '').localeCompare(a.period ?? ''));
}

function latestPeriods(facts: Fact[]): Map<string, string> {
  const latest = new Map<string, string>();
  for (const { field, period } of facts) {
    if (period && period > (latest.get(field) ?? '')) latest.set(field, period);
  }
  return latest;
}

const position = new Map(CATALOGUE.map((definition, index) => [definition.id, index]));
const order = (row: ComparisonRow) => position.get(row.field) ?? CATALOGUE.length;

/** A conflict is settled by one pair. The rest only add notes, and a reader needs few of those. */
const ENOUGH_CONFLICTS = 20;
const NOTES_SHOWN = 2;

function judge(
  facts: Fact[],
  documents: ComparableDocument[],
): { verdict: Verdict; note: string | null } {
  const sources = new Set(facts.map((fact) => fact.citation.documentId)).size;
  const tagOf = (fact: Fact) =>
    documents.find((document) => document.id === fact.citation.documentId)?.tag ?? '?';
  // Keyed by meaning, so "Ltd" and "Limited" do not each get a note about the same misspelling.
  const conflicts = new Map<string, { between: string; note: string | null }>();
  let loose: string | null = null;
  let varied = false;
  for (const [fact, other] of pairsToJudge(facts)) {
    const names = [tagOf(fact), tagOf(other)] as const;
    const apart = names[0] !== names[1];
    const { agreement, note } = compareValues(
      fact,
      other,
      apart ? [`Document ${names[0]}`, `Document ${names[1]}`] : undefined,
    );
    if (agreement === 'equivalent') {
      varied = true;
      loose ??= note;
    }
    if (agreement !== 'different') continue;
    const key = [fact.normalized, other.normalized].sort().join('|');
    if (conflicts.has(key)) continue;
    conflicts.set(key, { between: apart ? names.join(' and ') : `Within ${names[0]}`, note });
    if (conflicts.size >= ENOUGH_CONFLICTS) break;
  }
  if (conflicts.size > 0) {
    const noted = [...conflicts.values()].filter(({ note }) => note !== null);
    const shown = noted
      .slice(0, NOTES_SHOWN)
      .map(({ between, note }) => (conflicts.size > 1 ? `${between}: ${note}` : note));
    if (noted.length > NOTES_SHOWN) shown.push('Other pairs differ too.');
    return { verdict: 'conflict', note: shown.join(' ') || null };
  }
  if (sources < 2) return { verdict: 'single', note: null };
  return varied ? { verdict: 'equivalent', note: loose } : { verdict: 'match', note: null };
}

/**
 * Each different value against each other one. Where a document can rightly give
 * several, such as the addresses of two parties, two documents agree when any
 * value is in both, and one document cannot contradict itself.
 */
function* pairsToJudge(facts: Fact[]): Generator<[Fact, Fact]> {
  if (!mayRepeat(facts[0]?.field ?? '')) {
    const distinct = [...new Map(facts.map((fact) => [fact.value.trim(), fact])).values()];
    for (const [index, fact] of distinct.entries()) {
      for (const other of distinct.slice(index + 1)) yield [fact, other];
    }
    return;
  }
  const bySource = [...Map.groupBy(facts, (fact) => fact.citation.documentId).values()];
  for (const [index, left] of bySource.entries()) {
    for (const right of bySource.slice(index + 1)) {
      const pair = closestPair(left, right);
      if (pair) yield pair;
    }
  }
}

/** Past this many, only values that match exactly are found. */
const MAX_LOOSE_VALUES = 10;

function closestPair(left: Fact[], right: Fact[]): [Fact, Fact] | null {
  const values = new Map(right.map((fact) => [fact.normalized, fact]));
  for (const fact of left) {
    const same = values.get(fact.normalized);
    if (same) return [fact, same];
  }
  for (const fact of left.slice(0, MAX_LOOSE_VALUES)) {
    for (const other of right.slice(0, MAX_LOOSE_VALUES)) {
      if (compareValues(fact, other).agreement !== 'different') return [fact, other];
    }
  }
  return left[0] && right[0] ? [left[0], right[0]] : null;
}

function noteFormats(documents: ComparableDocument[], facts: Fact[], assumptions: string[]): void {
  for (const document of documents) {
    const own = facts.filter((fact) => fact.citation.documentId === document.id);
    const dates = own.filter(
      (fact) => fact.valueType === 'date' && parseDate(fact.value)?.ambiguous,
    );
    if (dates.length > 0) {
      assumptions.push(
        `${label(documents, document.id)} writes dates as numbers. ${dates[0]?.value} was read day first.`,
      );
    }
    const bare = own.filter(
      (fact) => fact.valueType === 'money' && fact.normalized.startsWith('?'),
    );
    if (bare.length > 0) {
      assumptions.push(
        `${label(documents, document.id)} gives ${bare.length === 1 ? 'an amount' : `${bare.length} amounts`} without a currency. ${bare.length === 1 ? 'It was' : 'They were'} compared as if the currency matched.`,
      );
    }
  }
}

function label(documents: ComparableDocument[], id: string): string {
  const document = documents.find((candidate) => candidate.id === id);
  return document ? `Document ${document.tag}` : 'A document';
}
