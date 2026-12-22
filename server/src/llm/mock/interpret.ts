import type { ComparisonRow, Fact, Severity } from '@assay/shared';
import { parseMoney } from '../../facts/normalise.ts';
import type { InterpretInput } from '../provider.ts';
import type { InterpretationReply } from '../schemas.ts';

type RawFinding = InterpretationReply['findings'][number];
type SummaryItem = InterpretationReply['summary'][number];

export function interpretationFor(input: InterpretInput): InterpretationReply {
  const facts = new Map(input.facts.map((fact) => [fact.id, fact]));
  const conflicts = input.comparison.filter((row) => row.verdict === 'conflict');
  const findings = conflicts.map((row) => discrepancy(row, input, facts));
  const observations = input.subjects.length > 1 ? acrossCompanies(input, facts) : [];
  const obligations = input.facts.filter((fact) => fact.category === 'obligation');
  const summary = [
    ...summariseAgreement(input, conflicts),
    ...observations.map(({ title, factIds }) => ({ text: `${title}.`, factIds })),
    ...summariseObligations(obligations),
  ];
  const rank: Record<Severity, number> = { high: 0, medium: 1, low: 2, info: 3 };
  return {
    summary: summary.length > 0 ? summary : summariseSingles(input),
    findings: [...findings, ...observations].sort((a, b) => rank[a.severity] - rank[b.severity]),
  };
}

const idsOf = (row: ComparisonRow) => row.cells.flatMap((cell) => cell.factIds);

const listOf = (words: string[]) =>
  words.length < 2 ? (words[0] ?? '') : `${words.slice(0, -1).join(', ')} and ${words.at(-1)}`;

function discrepancy(
  row: ComparisonRow,
  input: InterpretInput,
  facts: Map<string, Fact>,
): RawFinding {
  const tagOf = (fact: Fact) =>
    input.documents.find((document) => document.id === fact.citation.documentId)?.tag ?? '?';
  const stated = idsOf(row).flatMap((id) => facts.get(id) ?? []);
  const byValue = Map.groupBy(stated, (fact) => fact.value);
  const sides = [...byValue.values()].map((group) => {
    const tags = [...new Set(group.map(tagOf))];
    return `${tags.length > 1 ? 'Documents' : 'Document'} ${listOf(tags)} ${tags.length > 1 ? 'say' : 'says'} “${group[0]?.value}”`;
  });
  // Every value is in the table. Past a few, listing them again hides the point.
  const stand =
    sides.length > MOST_SIDES
      ? `The documents give ${sides.length} different values`
      : sides.join('. ');
  const what = `${row.label}${row.period ? ` for ${row.period}` : ''}`;
  return {
    kind: 'discrepancy',
    severity: severityOf(row, stated),
    title: `${what} does not agree`,
    explanation: `${stand}. ${row.note ?? ''} ${WHY[row.field] ?? ''}`.replace(/\s+/g, ' ').trim(),
    factIds: idsOf(row),
  };
}

const MOST_SIDES = 4;

const WHY: Record<string, string> = {
  licence_number: 'A licence that cannot be matched to the applicant cannot be relied on.',
  licence_expiry: 'Which date is right decides whether the licence is still in force.',
  registered_address: 'The address has to be settled before anything is sent to it.',
  revenue: 'Ask which figure is audited before using either one.',
  company_name: 'Check that this is the same legal entity.',
  maturity_date: 'The later document may be meant to replace the earlier one.',
  interest_rate: 'The later document may be meant to replace the earlier one.',
};

function severityOf(row: ComparisonRow, facts: Fact[]): Severity {
  if (row.category === 'licence' || row.valueType === 'identifier' || row.valueType === 'address') {
    return 'high';
  }
  if (row.valueType === 'money') {
    const amounts = facts.flatMap((fact) => parseMoney(fact.value)?.amount ?? []);
    const largest = Math.max(...amounts.map(Math.abs));
    return (Math.max(...amounts) - Math.min(...amounts)) / largest >= 0.05 ? 'high' : 'medium';
  }
  return 'medium';
}

function summariseAgreement(input: InterpretInput, conflicts: ComparisonRow[]): SummaryItem[] {
  const agreed = input.comparison.filter(
    (row) => row.verdict === 'match' || row.verdict === 'equivalent',
  );
  const names = (rows: ComparisonRow[]) =>
    listOf([...new Set(rows.map((row) => row.label.toLowerCase()))]);
  return [
    ...(conflicts.length > 0
      ? [
          {
            text: `The documents disagree on ${names(conflicts)}.`,
            factIds: conflicts.flatMap(idsOf),
          },
        ]
      : []),
    ...(agreed.length > 0
      ? [{ text: `They agree on ${names(agreed)}.`, factIds: agreed.flatMap(idsOf) }]
      : []),
  ];
}

function summariseObligations(obligations: Fact[]): SummaryItem[] {
  if (obligations.length === 0) return [];
  const timed = obligations.filter((fact) => /\b(within|by|on|before)\b[^.]*\d/i.test(fact.value));
  return [
    {
      text: `The documents place ${obligations.length === 1 ? 'one obligation' : 'several obligations'} on the parties${timed.length > 0 ? ', some with a deadline' : ''}.`,
      factIds: obligations.map((fact) => fact.id),
    },
  ];
}

function summariseSingles({ facts, documents }: InterpretInput): SummaryItem[] {
  if (facts.length === 0) return [];
  const labels = [...new Set(facts.map((fact) => fact.label.toLowerCase()))].slice(0, 6);
  return [
    {
      text:
        documents.length === 1
          ? `Only one document was analysed, so there is nothing to compare it with. It gives ${listOf(labels)}.`
          : `Nothing here is stated by more than one document. The documents give ${listOf(labels)}.`,
      factIds: facts.slice(0, 12).map((fact) => fact.id),
    },
  ];
}

interface Company {
  name: string;
  figures: Map<string, { amount: number; currency: string; id: string; value: string }>;
}

function acrossCompanies(input: InterpretInput, facts: Map<string, Fact>): RawFinding[] {
  const latest = input.comparison
    .filter((row) => row.field === 'revenue' && row.period)
    .map((row) => row.period ?? '')
    .sort()
    .at(-1);
  const companies = input.subjects.map((subject): Company => {
    const rows = input.comparison.filter(
      (row) =>
        row.subjectId === subject.id &&
        row.valueType === 'money' &&
        (!row.period || row.period === latest),
    );
    const figures = rows.flatMap((row) => {
      const fact = facts.get(idsOf(row)[0] ?? '');
      const amount = fact ? parseMoney(fact.value)?.amount : undefined;
      return fact && amount !== undefined
        ? [
            [
              row.field,
              {
                amount,
                currency: fact.normalized.split(' ')[0] ?? '?',
                id: fact.id,
                value: fact.value,
              },
            ] as const,
          ]
        : [];
    });
    return { name: subject.name, figures: new Map(figures) };
  });
  const when = latest ? ` in ${latest}` : '';
  return [
    ...largest(companies, 'revenue', 'Revenue', when),
    ...ratio(
      companies,
      'net_profit',
      'revenue',
      'Net margin',
      'highest',
      when,
      'net profit as a share of revenue',
    ),
    ...ratio(
      companies,
      'total_liabilities',
      'total_assets',
      'Liabilities to assets',
      'highest',
      when,
      'total liabilities as a share of total assets',
    ),
  ];
}

function largest(companies: Company[], field: string, label: string, when: string): RawFinding[] {
  const ranked = companies
    .flatMap((company) => {
      const figure = company.figures.get(field);
      return figure ? [{ name: company.name, ...figure }] : [];
    })
    .sort((a, b) => b.amount - a.amount);
  // Ranking rupees against euros would need an exchange rate no document gives.
  if (ranked.length < 2 || new Set(ranked.map((entry) => entry.currency)).size > 1) return [];
  return [
    {
      kind: 'observation',
      severity: 'info',
      title: `${ranked[0]?.name} has the largest ${label.toLowerCase()}${when}`,
      explanation: `${label}${when}, largest first: ${ranked.map((entry) => `${entry.name} ${entry.value}`).join('; ')}.`,
      factIds: ranked.map((entry) => entry.id),
    },
  ];
}

function ratio(
  companies: Company[],
  top: string,
  bottom: string,
  label: string,
  extreme: string,
  when: string,
  meaning: string,
): RawFinding[] {
  const ranked = companies
    .flatMap((company) => {
      const a = company.figures.get(top);
      const b = company.figures.get(bottom);
      return a && b && b.amount > 0
        ? [{ name: company.name, share: (a.amount / b.amount) * 100, ids: [a.id, b.id] }]
        : [];
    })
    .sort((a, b) => b.share - a.share);
  if (ranked.length < 2) return [];
  const loss = ranked.filter((entry) => entry.share < 0).map((entry) => entry.name);
  return [
    {
      kind: 'observation',
      severity: 'info',
      title: `${label} is ${extreme} at ${ranked[0]?.name}${when}`,
      explanation: `Worked out as ${meaning}: ${ranked.map((entry) => `${entry.name} ${entry.share.toFixed(1)}%`).join('; ')}.${loss.length > 0 ? ` ${listOf(loss)} made a loss.` : ''}`,
      factIds: ranked.flatMap((entry) => entry.ids),
    },
  ];
}
