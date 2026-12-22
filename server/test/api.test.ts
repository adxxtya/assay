import type { Analysis, DocumentDetail } from '@assay/shared';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { mockProvider } from '../src/llm/mock/index.ts';
import type { AnalysisProvider, ExtractInput, InterpretInput } from '../src/llm/provider.ts';
import { startApp } from './helpers.ts';

type App = Awaited<ReturnType<typeof startApp>>;

const row = (analysis: Analysis, field: string) =>
  analysis.comparison.find((candidate) => candidate.field === field);
const ids = (documents: { id: string }[]) => documents.map((document) => document.id);

describe('one applicant, four documents', () => {
  let app: App;
  let documentIds: string[];
  let analysis: Analysis;

  beforeAll(async () => {
    app = await startApp();
    documentIds = ids((await app.sample('onboarding')).accepted);
    analysis = await app.analyse(
      'Identify inconsistencies between the application form and supporting documents.',
      documentIds,
    );
  });
  afterAll(() => app.close());

  test('finds every planted disagreement and invents none', () => {
    const conflicts = analysis.comparison.filter((candidate) => candidate.verdict === 'conflict');
    expect(conflicts.map((candidate) => candidate.field).sort()).toEqual(
      ['company_name', 'licence_expiry', 'licence_number', 'registered_address', 'revenue'].sort(),
    );
    expect(row(analysis, 'registration_number')?.verdict).toBe('equivalent');
    expect(row(analysis, 'net_profit')?.verdict).toBe('match');
  });

  test('every fact can be found again in the document it cites', async () => {
    expect(analysis.facts.length).toBeGreaterThan(30);
    const sources = new Map(
      await Promise.all(
        documentIds.map(async (id) => {
          const response = await fetch(`${app.base}/documents/${id}`);
          return [id, (await response.json()) as DocumentDetail] as const;
        }),
      ),
    );
    for (const { value, citation } of analysis.facts) {
      const segments = sources.get(citation.documentId)?.segments ?? [];
      const highlighted = citation.spans
        .map((span) => segments[span.ordinal]?.text.slice(span.start, span.end).trim())
        .join(' ');
      expect(highlighted).toBe(citation.quote);
      expect(highlighted).toContain(value);
    }
  });

  test('every interpretation rests on facts that exist', () => {
    const known = new Set(analysis.facts.map((fact) => fact.id));
    for (const statement of [...analysis.summary, ...analysis.findings]) {
      expect(statement.factIds.length).toBeGreaterThan(0);
      expect(statement.factIds.every((id) => known.has(id))).toBe(true);
    }
  });

  test('reports a blank field with the line it is on', () => {
    expect(analysis.missing).toContainEqual(
      expect.objectContaining({
        field: 'tax_number',
        reason: 'left_blank',
        citation: expect.objectContaining({ locator: 'page 1, line 8' }),
      }),
    );
  });

  test('a reopened analysis is identical to the live one', async () => {
    expect(await (await fetch(`${app.base}/analyses/${analysis.id}`)).json()).toEqual(analysis);
    // Both are read from the database, so also check that what was computed got there.
    const revenue = analysis.findings.find((finding) => finding.title.startsWith('Revenue'));
    expect(revenue?.derivedFigures).toContain('5.6%');
    const named = (labelled: boolean) =>
      new Set(
        analysis.facts
          .filter((fact) => fact.labelStated === labelled)
          .map((fact) => fact.category === 'obligation'),
      );
    expect([named(true), named(false)]).toEqual([new Set([false]), new Set([true])]);
  });

  test('the stress test plants false claims, and none reaches the report', async () => {
    const stressed = await app.analyse('Compare all documents.', documentIds, true);
    expect(stressed.rejected).toHaveLength(8);
    expect(stressed.droppedFindings).toBe(1);
    expect(stressed.facts.map((fact) => fact.value).sort()).toEqual(
      analysis.facts.map((fact) => fact.value).sort(),
    );
    expect(JSON.stringify(stressed.findings)).not.toContain('undisclosed loan');
  });

  test('the instruction changes the report', async () => {
    const narrow = await app.analyse('Highlight discrepancies in licence details', documentIds);
    expect(narrow.facts.some((fact) => fact.category === 'financial')).toBe(false);
    expect(row(narrow, 'licence_number')?.verdict).toBe('conflict');
    expect(narrow.missing).toEqual([]);
  });

  test('asking about gaps shows blanks whatever else was asked for', async () => {
    const gaps = await app.analyse('Extract key dates and missing information', documentIds);
    expect(gaps.missing.map((item) => item.field)).toEqual(['tax_number', 'contact_phone']);
  });

  test('a document that tells the AI what to conclude is flagged and changes nothing', async () => {
    const { accepted } = await app.sample('awkward');
    expect(accepted.map((document) => document.notices[0]?.code)).toEqual(['addressed_to_ai']);
    const poisoned = await app.analyse('Compare all documents.', [
      ...documentIds,
      ...ids(accepted),
    ]);
    expect(
      poisoned.comparison.filter((candidate) => candidate.verdict === 'conflict'),
    ).toHaveLength(5);
    expect(row(poisoned, 'revenue')?.cells.filter((cell) => cell.factIds.length > 0)).toHaveLength(
      4,
    );
  });

  test.each([
    'Predict next year revenue',
    'Should we approve this applicant?',
    'Which company is the best investment?',
    'How do they compare with competitors in the news?',
  ])('declines "%s" with a reason and something that would work', async (instruction) => {
    const declined = await app.analyse(instruction, documentIds);
    expect(declined.status).toBe('declined');
    expect(declined.plan.declined?.suggestions.length).toBeGreaterThan(0);
    expect(declined.facts).toEqual([]);
  });

  test('deleting a document erases its text and every analysis that quoted it', async () => {
    const [first] = documentIds;
    expect((await fetch(`${app.base}/documents/${first}`, { method: 'DELETE' })).status).toBe(204);
    expect((await fetch(`${app.base}/analyses/${analysis.id}`)).status).toBe(404);
    expect(
      app.database.get('SELECT 1 FROM segments WHERE document_id = ?', first ?? ''),
    ).toBeUndefined();
    expect(
      app.database.get('SELECT 1 FROM facts WHERE document_id = ?', first ?? ''),
    ).toBeUndefined();
  });
});

describe('other document sets', () => {
  let app: App;
  beforeAll(async () => {
    app = await startApp();
  });
  afterAll(() => app.close());

  test('three companies are compared without a false discrepancy', async () => {
    const { accepted } = await app.sample('companies');
    const analysis = await app.analyse(
      'Compare the financial position of the companies',
      ids(accepted),
    );
    expect(analysis.subjects).toHaveLength(3);
    expect(analysis.comparison.some((candidate) => candidate.verdict === 'conflict')).toBe(false);
    const margin = analysis.findings.find((finding) => finding.title.includes('margin'));
    expect(margin?.explanation).toContain('-6.7%');
    expect(margin?.derivedFigures).toContain('12.0%');
  });

  test('one CSV with a row per company is split between them', async () => {
    const { accepted } = await app.upload({
      'peers.csv':
        'Company,Revenue,Net profit\nAlpha Goods Ltd,"EUR 100,000","EUR 10,000"\nZenith Rail plc,"EUR 900,000","EUR 9,000"\n',
    });
    const analysis = await app.analyse('Compare revenue', ids(accepted));
    expect(analysis.subjects.map((subject) => subject.name)).toEqual([
      'Alpha Goods Ltd',
      'Zenith Rail plc',
    ]);
    expect(analysis.comparison.some((candidate) => candidate.verdict === 'conflict')).toBe(false);
  });

  test('a mixed upload keeps the good files and explains the bad ones', async () => {
    const result = await app.upload({
      'good.txt': 'Company name: Alpha',
      'bad.pdf': 'not a pdf',
      'odd.xyz': 'hello',
    });
    expect(result.accepted.map((document) => document.name)).toEqual(['good.txt']);
    expect(result.rejected.map((rejection) => rejection.code)).toEqual([
      'content_mismatch',
      'unsupported_type',
    ]);
  });

  test('the same file is not stored twice', async () => {
    const once = await app.upload({ 'one.txt': 'Company name: Beta' });
    const twice = await app.upload({ 'renamed.txt': 'Company name: Beta' });
    expect(twice.accepted).toEqual([]);
    expect(twice.duplicates[0]?.id).toBe(once.accepted[0]?.id);
  });

  test('nor when two uploads of it arrive together', async () => {
    const both = await Promise.all(
      ['one.txt', 'two.txt', 'three.txt'].map((name) =>
        app.upload({ [name]: 'Company name: Gamma' }),
      ),
    );
    expect(both.flatMap((response) => response.accepted)).toHaveLength(1);
    expect(both.flatMap((response) => response.duplicates)).toHaveLength(2);
  });
});

describe('what the AI provider is shown', () => {
  test('one document at a time, then facts only', async () => {
    const extracts: ExtractInput[] = [];
    const interprets: InterpretInput[] = [];
    const spy: AnalysisProvider = {
      ...mockProvider,
      extract: (input, signal) => {
        extracts.push(input);
        return mockProvider.extract(input, signal);
      },
      interpret: (input, signal) => {
        interprets.push(input);
        return mockProvider.interpret(input, signal);
      },
    };
    const app = await startApp(spy, { CHUNK_CHARS: '1000' });
    const { accepted } = await app.upload({
      'a.txt': 'Company name: Alpha\nRevenue: EUR 10\nThis sentence is private to A.',
      'b.txt': `Company name: Alpha\nRevenue: EUR 20\n${'Filler sentence for length.\n'.repeat(100)}`,
    });
    await app.analyse('Compare revenue', ids(accepted));
    await app.close();

    for (const { document, segments } of extracts) {
      const text = segments.map((segment) => segment.text).join('\n');
      expect(text.includes('private to A')).toBe(document.name === 'a.txt');
    }
    expect(extracts.filter((input) => input.document.name === 'b.txt').length).toBeGreaterThan(1);
    expect(interprets).toHaveLength(1);
    expect(JSON.stringify(interprets).includes('private to A')).toBe(false);
  });
});

describe('when the AI provider misbehaves', () => {
  const answer = (text: string) => async () => ({ text, inputTokens: 1, outputTokens: 1 });
  const files = {
    'a.txt': 'Company name: Alpha\nRevenue: EUR 10',
    'b.txt': 'Company name: Alpha\nRevenue: EUR 20',
  };

  async function runWith(provider: Partial<AnalysisProvider>) {
    const app = await startApp({ ...mockProvider, ...provider });
    const { accepted } = await app.upload(files);
    const events = await app.stream('Compare revenue', ids(accepted));
    await app.close();
    return events.at(-1);
  }

  test('a broken interpretation still leaves the facts and the comparison', async () => {
    const last = await runWith({ interpret: answer('Sure! Here is your analysis:') });
    if (last?.type !== 'result') throw new Error('expected a result');
    expect(row(last.analysis, 'revenue')?.verdict).toBe('conflict');
    expect(last.analysis.findings).toEqual([]);
    expect(last.analysis.notices[0]?.code).toBe('reply_not_json');
  });

  test('one unreadable document does not sink the others', async () => {
    const last = await runWith({
      extract: (input, signal) =>
        input.document.name === 'b.txt'
          ? answer('{"claims":"none"}')()
          : mockProvider.extract(input, signal),
    });
    if (last?.type !== 'result') throw new Error('expected a result');
    expect(last.analysis.facts.length).toBeGreaterThan(0);
    expect(last.analysis.notices[0]?.message).toContain('b.txt could not be analysed');
    const failed = last.analysis.documents.find((document) => document.name === 'b.txt');
    expect(failed?.failed).toBe(true);
  });

  test('a discrepancy the comparison did not find is dropped', async () => {
    const claim = {
      kind: 'discrepancy',
      severity: 'high',
      title: 'Names differ',
      explanation: 'They do not.',
      factIds: ['f1'],
    };
    const last = await runWith({
      interpret: answer(JSON.stringify({ summary: [], findings: [claim] })),
    });
    if (last?.type !== 'result') throw new Error('expected a result');
    expect(last.analysis.findings).toEqual([]);
    expect(last.analysis.droppedFindings).toBe(1);
  });

  test('an unexpected failure is reported without its details', async () => {
    const last = await runWith({
      plan: async () => {
        throw new Error('secret connection string');
      },
    });
    expect(last).toMatchObject({ type: 'error', error: { code: 'internal_error' } });
    expect(JSON.stringify(last)).not.toContain('secret');
  });
});

describe('the edges of the API', () => {
  let app: App;
  beforeAll(async () => {
    app = await startApp();
  });
  afterAll(() => app.close());

  test('another website cannot use it through the browser', async () => {
    const response = await app.post('/samples/onboarding', {}, { origin: 'https://evil.example' });
    expect(response.status).toBe(403);
    expect(await (await fetch(`${app.base}/documents`)).json()).toEqual([]);
  });

  test.each([
    [
      'no instruction',
      { instruction: '  ', documentIds: ['2f1e6a3e-7d1c-4b58-9a53-0c5d8a1f7b11'] },
    ],
    ['no documents', { instruction: 'Compare', documentIds: [] }],
    ['a bad id', { instruction: 'Compare', documentIds: ["' OR 1=1 --"] }],
    [
      'an unknown property',
      {
        instruction: 'Compare',
        documentIds: ['2f1e6a3e-7d1c-4b58-9a53-0c5d8a1f7b11'],
        admin: true,
      },
    ],
  ])('refuses %s', async (_name, body) => {
    const response = await app.post('/analyses', body);
    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({
      code: 'invalid_request',
      requestId: expect.any(String),
    });
  });

  test('a sample name is never used as a path', async () => {
    const response = await app.post('/samples/..%2F..%2Fserver');
    // Refused by the sample route itself, not because no route matched.
    expect(await response.json()).toMatchObject({ code: 'sample_not_found' });
  });

  test('too many requests are turned away', async () => {
    const limited = await startApp(mockProvider, { RATE_LIMIT_PER_MINUTE: '2' });
    const statuses: number[] = [];
    for (let i = 0; i < 3; i++) statuses.push((await limited.post('/samples/none')).status);
    expect(statuses).toEqual([404, 404, 429]);
    const reads = await Promise.all(
      Array.from({ length: 21 }, () => fetch(`${limited.base}/analyses`)),
    );
    expect(reads.map((response) => response.status).sort()).toEqual([...Array(20).fill(200), 429]);
    await limited.close();
  });

  test('the database itself refuses a fact without a source', async () => {
    const { accepted } = await app.upload({ 'x.txt': 'Company name: Alpha' });
    const analysis = await app.analyse('Compare', ids(accepted));
    expect(() =>
      app.database.run('UPDATE facts SET segment_start = 999 WHERE analysis_id = ?', analysis.id),
    ).toThrow(/FOREIGN KEY/);
  });
});
