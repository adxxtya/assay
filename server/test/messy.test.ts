import type { Analysis } from '@assay/shared';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { mockProvider } from '../src/llm/mock/index.ts';
import type { AnalysisProvider } from '../src/llm/provider.ts';
import { startApp } from './helpers.ts';

type App = Awaited<ReturnType<typeof startApp>>;

/** Layouts that independent review showed being misread. Each one went wrong once. */
describe('documents as people really write them', () => {
  let app: App;
  beforeEach(async () => {
    app = await startApp();
  });
  afterEach(() => app.close());

  const read = async (files: Record<string, string>, stressTest = false) => {
    const { accepted } = await app.upload(files);
    return app.analyse(
      'Compare the information across all documents',
      accepted.map((document) => document.id),
      stressTest,
    );
  };
  /** "verdict: A values / B values" for each row of a field, latest period first. */
  const outcome = ({ comparison, facts }: Analysis, field: string) =>
    comparison
      .filter((row) => row.field === field)
      .map(
        (row) =>
          `${row.period ?? ''} ${row.verdict}: ${row.cells
            .map((cell) =>
              cell.factIds.map((id) => facts.find((fact) => fact.id === id)?.value).join(' + '),
            )
            .join(' / ')}`,
      );
  const conflicts = ({ comparison }: Analysis) =>
    comparison.filter((row) => row.verdict === 'conflict').map((row) => row.label);

  test('a semicolon inside a CSV cell does not move its neighbours', async () => {
    const analysis = await read({
      'a.csv':
        'Company,Notes,Revenue,Net profit\nAcme Ltd,Restated; see audit,EUR 9750000,EUR 1170000\n',
    });
    expect(outcome(analysis, 'revenue')).toEqual([' single: EUR 9750000']);
    expect(outcome(analysis, 'net_profit')).toEqual([' single: EUR 1170000']);
  });

  test('terms set with "shall be" are compared as well as listed', async () => {
    const analysis = await read({
      'agreement.txt':
        'Loan agreement\nBorrower: Acme Ltd\nThe interest rate shall be 5.75% per annum.\nAnnual revenue must not fall below EUR 3,000,000.\n',
      'amendment.txt':
        'Amendment\nBorrower: Acme Ltd\nThe interest rate shall be 7.25% per annum.\n',
    });
    expect(outcome(analysis, 'interest_rate')).toEqual([' conflict: 5.75% / 7.25%']);
    expect(outcome(analysis, 'revenue')).toEqual([]);
    expect(analysis.facts.filter((fact) => fact.category === 'obligation')).toHaveLength(3);
    expect(analysis.missing.map((item) => item.field)).not.toContain('interest_rate');
  });

  test.each([
    [
      'a notes column',
      'accounts.txt',
      'Annual results\nCompany name: Acme Ltd\nNote      2025         2024\nRevenue             3         4,850,000    4,100,000\nNet profit          420,000      390,000\n',
      ['FY2025 single: 4,850,000', 'FY2024 single: 4,100,000'],
      'revenue',
    ],
    [
      'dates as headings',
      'accounts.txt',
      'Balance sheet\nCompany name: Acme Ltd\n31 Dec 2025     31 Dec 2024\nTotal assets        EUR 6,200,000   EUR 5,400,000\n',
      ['FY2025 single: EUR 6,200,000', 'FY2024 single: EUR 5,400,000'],
      'total_assets',
    ],
    [
      'counts as well as money',
      'accounts.csv',
      'Item,FY2025,FY2024,Change\nNumber of employees,48,45,3\n',
      ['FY2025 single: 48', 'FY2024 single: 45'],
      'employees',
    ],
  ])(
    'two years of accounts do not contradict each other: %s',
    async (_, name, text, expected, field) => {
      const analysis = await read({ [name]: text });
      expect(outcome(analysis, field)).toEqual(expected);
      expect(conflicts(analysis)).toEqual([]);
    },
  );

  test.each([
    [
      'two parties to an invoice',
      {
        'a.txt':
          'INVOICE\nSupplier: Brightline\nAddress: 4 Mill Lane, Cork\nAddress: 14 Quay Street, Galway\n',
      },
    ],
    [
      'signing and starting on different days',
      { 'a.txt': 'Contract\nDate of agreement: 1 March 2026\nCommencement date: 1 April 2026\n' },
    ],
    [
      'a company and the person applying for it',
      { 'a.txt': 'Application form\nCompany name: Acme Ltd\nApplicant: Aoife Byrne\n' },
    ],
    ['past employers', { 'a.txt': 'CV\nCompany: Infosys\nCompany: Wipro\n' }],
    ['regions of one company', { 'a.csv': 'Region,Revenue\nNorth,EUR 100\nSouth,EUR 200\n' }],
    [
      'two people',
      {
        'a.txt': 'CV\nEmail: asha@example.com\nPhone: +91 98100 00001\nSkills: Go\n',
        'b.txt': 'CV\nEmail: ben@example.com\nPhone: +44 7700 900001\nSkills: Java\n',
      },
    ],
    ['labels that are not in Latin letters', { 'a.txt': 'Имя: Иван Петров\nГород: Москва\n' }],
  ])('different things are not a conflict: %s', async (_, files) => {
    const analysis = await read(files);
    expect(conflicts(analysis)).toEqual([]);
    expect(analysis.facts.length).toBeGreaterThan(1);
  });

  test('an address on the line under its label is not called blank', async () => {
    const analysis = await read({
      'form.txt':
        'Application form\nCompany name: Acme Ltd\nRegistered address:\n14 Quay Street\nGalway\nTax registration number:\n\nDeclaration\n',
    });
    expect(outcome(analysis, 'registered_address')).toEqual([' single: 14 Quay Street Galway']);
    expect(
      analysis.missing.filter((item) => item.reason === 'left_blank').map((item) => item.field),
    ).toEqual(['tax_number']);
  });

  test('the figure a sentence ends on is the one that is read', async () => {
    const analysis = await read({
      'a.txt': 'Annual revenue increased by EUR 300,000 to EUR 4,850,000.\n',
    });
    expect(outcome(analysis, 'revenue')).toEqual([' single: EUR 4,850,000']);
  });

  test('a table in Markdown is read', async () => {
    const analysis = await read({
      'a.md': '| Field | Value |\n| --- | --- |\n| Interest rate | 5.75% |\n',
    });
    expect(outcome(analysis, 'interest_rate')).toEqual([' single: 5.75%']);
  });

  test('a bare figure takes the one currency its document uses, and no other', async () => {
    const files = (currency: string) => ({
      'a.txt': `Reporting currency: EUR\nCompany name: Acme Ltd\nRevenue: 5,000,000\n`,
      'b.txt': `Company name: Acme Ltd\nRevenue: ${currency} 5,000,000\n`,
    });
    expect(conflicts(await read(files('GBP')))).toEqual(['Revenue']);
    expect(conflicts(await read(files('EUR')))).toEqual([]);
  });

  test('companies reporting in different currencies are not ranked', async () => {
    const analysis = await read({
      'a.txt': 'Company name: Alder Freight plc\nRevenue (FY2025): EUR 5,000,000\n',
      'b.txt': 'Company name: Bharat Foods Pvt Ltd\nRevenue (FY2025): INR 90,000,000\n',
    });
    expect(analysis.subjects).toHaveLength(2);
    expect(analysis.findings).toEqual([]);
  });

  test('every false claim planted among unfamiliar labels is caught', async () => {
    const analysis = await read(
      {
        'a.txt': 'Invoice number: INV-2041\nPurchase order: PO-7788\nAmount due: EUR 1,200\n',
        'b.txt': 'Invoice number: INV-2042\nPurchase order: PO-7790\nAmount due: EUR 900\n',
      },
      true,
    );
    expect(analysis.rejected).toHaveLength(4);
    expect(analysis.facts).toHaveLength(6);
  });
});

const analysed = async (
  files: Record<string, string>,
  instruction = 'Compare everything',
  env = {},
) => {
  const app = await startApp(mockProvider, env);
  const { accepted } = await app.upload(files);
  const analysis = await app.analyse(
    instruction,
    accepted.map((d) => d.id),
  );
  await app.close();
  return analysis;
};

test('what was assumed is disclosed', async () => {
  const one = await analysed({
    'a.txt': 'Company name: Acme Ltd\nExpiry date: 03/04/2026\n',
    'b.txt': 'Revenue: 500\n',
  });
  expect(one.assumptions.join('|')).toMatch(/read day first/);
  expect(one.assumptions.join('|')).toMatch(/without a currency/);
  expect(one.assumptions.join('|')).toMatch(/does not name a company/);
  const none = await analysed({ 'a.txt': 'Revenue: EUR 5\n', 'b.txt': 'Revenue: EUR 6\n' });
  expect(none.assumptions.join('|')).toMatch(/No document names a company/);
});

test('an unnamed document is not dropped beside several companies', async () => {
  const analysis = await analysed({
    'a.txt': 'Company name: Alder Freight plc\n',
    'b.txt': 'Company name: Brindle Foods Ltd\n',
    'c.txt': 'Revenue: EUR 6\n',
  });
  expect(analysis.subjects).toHaveLength(3);
});

test('one fact however often it is repeated', async () => {
  const analysis = await analysed({ 'a.txt': 'Company name: Acme Ltd\n'.repeat(5) });
  expect(analysis.facts).toHaveLength(1);
});

test('key dates includes a licence expiry', async () => {
  const analysis = await analysed(
    { 'a.txt': 'Trade licence\nExpiry date: 1 March 2027\n' },
    'Extract key dates',
  );
  expect(analysis.facts.map((f) => f.field)).toContain('licence_expiry');
});

test('a very long document says it was cut', async () => {
  const analysis = await analysed(
    { 'a.txt': `Company name: Acme Ltd\n${`${'x'.repeat(400)}\n`.repeat(200)}` },
    'Compare everything',
    { CHUNK_CHARS: '1000' },
  );
  expect(analysis.notices.map((n) => n.code)).toContain('document_truncated');
});

test.each([';', '\t'])('a CSV separated by %j is read as columns', async (mark) => {
  const analysis = await analysed({ 'a.csv': `Company${mark}Revenue\nAcme Ltd${mark}EUR 5\n` });
  expect(analysis.facts.map((fact) => fact.value)).toEqual(['Acme Ltd', 'EUR 5']);
});

test('a document deleted while it is being analysed is explained', async () => {
  let release = () => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  let entered = () => {};
  const reached = new Promise<void>((resolve) => {
    entered = resolve;
  });
  const slow: AnalysisProvider = {
    ...mockProvider,
    async interpret(input, signal) {
      entered();
      await held;
      return mockProvider.interpret(input, signal);
    },
  };
  const app = await startApp(slow);
  const { accepted } = await app.upload({ 'a.txt': 'Company name: Acme Ltd\n' });
  const [id = ''] = accepted.map((document) => document.id);
  const running = app.stream('Compare everything', [id]);
  await reached;
  await fetch(`${app.base}/documents/${id}`, { method: 'DELETE' });
  release();
  expect((await running).at(-1)).toMatchObject({
    type: 'error',
    error: { code: 'document_not_found' },
  });
  await app.close();
});

test('the stress test treats a malformed reply like any other run does', async () => {
  const broken: AnalysisProvider = {
    ...mockProvider,
    async extract(input, signal) {
      const reply = await mockProvider.extract(input, signal);
      return input.document.name === 'b.txt' ? { ...reply, text: '{"claims": [' } : reply;
    },
  };
  const app = await startApp(broken);
  const { accepted } = await app.upload({
    'a.txt': 'Company name: Acme Ltd\nRevenue: EUR 5\n',
    'b.txt': 'Company name: Acme Ltd\nRevenue: EUR 6\n',
  });
  const analysis = await app.analyse(
    'Compare everything',
    accepted.map((document) => document.id),
    true,
  );
  expect(analysis.documents.map((document) => document.failed)).toEqual([false, true]);
  await app.close();
});
