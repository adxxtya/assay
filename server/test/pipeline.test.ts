import { describe, expect, test } from 'vitest';
import { mockProvider } from '../src/llm/mock/index.ts';
import type { AnalysisProvider } from '../src/llm/provider.ts';
import { ground } from '../src/pipeline/ground.ts';
import { startApp } from './helpers.ts';

const reply = (value: unknown) => async () => ({
  text: JSON.stringify(value),
  inputTokens: 1,
  outputTokens: 1,
});
test('ground keeps only statements whose every citation is real', () => {
  const fact = { id: 'f1', value: 'x', normalized: 'x', period: null, citation: { quote: 'x' } };
  const lines = [['f1'], [], ['f1', 'nope'], ['nope']].map((factIds) => ({ text: 't', factIds }));
  const findings = lines.map(({ factIds }) => ({
    kind: 'observation' as const,
    severity: 'low' as const,
    title: 't',
    explanation: 'e',
    factIds,
  }));
  const grounded = ground({ summary: lines, findings }, [fact] as never, []);
  expect(grounded.summary.map((l) => l.factIds)).toEqual([['f1']]);
  expect(grounded.findings.map((l) => l.factIds)).toEqual([['f1']]);
  expect(grounded.dropped).toBe(6);
});

test('the planner sees no document text', async () => {
  const seen: unknown[] = [];
  const app = await startApp({
    ...mockProvider,
    plan: (input, signal) => {
      seen.push(input);
      return mockProvider.plan(input, signal);
    },
  });
  const { accepted } = await app.upload({ 'a.txt': 'This sentence is private to A.' });
  await app.analyse(
    'Compare everything',
    accepted.map((d) => d.id),
  );
  expect(JSON.stringify(seen)).not.toContain('private to A');
  await app.close();
});

test('a claim about a line that was not sent is refused', async () => {
  const claim = {
    field: 'company_name',
    label: 'Company name',
    type: 'name',
    value: 'Alpha',
    period: null,
    entity: null,
    segment: 0,
    quote: 'Company name: Alpha',
  };
  const app = await startApp(
    {
      ...mockProvider,
      // Only answers for parts that do NOT hold line 0.
      extract: async (input) =>
        reply({ claims: input.segments[0]?.ordinal === 0 ? [] : [claim] })(),
    },
    { CHUNK_CHARS: '1000' },
  );
  const { accepted } = await app.upload({
    'a.txt': `Company name: Alpha\n${'Filler sentence for length.\n'.repeat(100)}`,
  });
  const analysis = await app.analyse(
    'Compare everything',
    accepted.map((d) => d.id),
  );
  expect(analysis.facts).toEqual([]);
  expect(analysis.rejected.length).toBeGreaterThan(0);
  await app.close();
});

describe('failures', () => {
  const run = async (override: Partial<AnalysisProvider>) => {
    const app = await startApp({ ...mockProvider, ...override });
    const { accepted } = await app.upload({ 'a.txt': 'Company name: Alpha' });
    const events = await app.stream(
      'Compare everything',
      accepted.map((d) => d.id),
    );
    await app.close();
    return events.at(-1);
  };
  const bug = async () => {
    throw new TypeError('bug');
  };
  test('every document unreadable is an error, not an empty report', async () => {
    expect(await run({ extract: reply('no') })).toMatchObject({
      type: 'error',
      error: { code: 'analysis_failed' },
    });
  });
  test.each(['extract', 'interpret'] as const)('a bug in %s is not swallowed', async (stage) => {
    expect(await run({ [stage]: bug })).toMatchObject({
      type: 'error',
      error: { code: 'internal_error' },
    });
  });
});

test('a document that could not be read has no missing fields', async () => {
  const app = await startApp({
    ...mockProvider,
    extract: async (input, signal) =>
      input.document.name === 'application-form.txt'
        ? { text: 'no', inputTokens: 1, outputTokens: 1 }
        : mockProvider.extract(input, signal),
  });
  const { accepted } = await app.upload({
    'application-form.txt': 'Application form\nCompany name: Acme Ltd\n',
    'b.txt': 'Company name: Acme Ltd\n',
  });
  const analysis = await app.analyse(
    'Compare everything',
    accepted.map((d) => d.id),
  );
  expect(analysis.missing).toEqual([]);
  await app.close();
});

test('no more than four calls to the provider run at once', async () => {
  let running = 0;
  let most = 0;
  const app = await startApp({
    ...mockProvider,
    async extract(input, signal) {
      running += 1;
      most = Math.max(most, running);
      await new Promise((resolve) => setTimeout(resolve, 20));
      running -= 1;
      return mockProvider.extract(input, signal);
    },
  });
  const files = Array.from({ length: 8 }, (_, n) => [`${n}.txt`, `Company name: Company ${n}`]);
  const { accepted } = await app.upload(Object.fromEntries(files));
  await app.analyse(
    'Compare everything',
    accepted.map((d) => d.id),
  );
  expect(most).toBe(4);
  await app.close();
});

test('closing the page stops the calls that have not started', async () => {
  let calls = 0;
  let stopped = () => {};
  const aborted = new Promise<void>((resolve) => {
    stopped = resolve;
  });
  const app = await startApp({
    ...mockProvider,
    extract: (_input, signal) => {
      calls += 1;
      return new Promise((_resolve, reject) => {
        signal.addEventListener('abort', () => {
          stopped();
          reject(signal.reason);
        });
      });
    },
  });
  const files = Array.from({ length: 8 }, (_, n) => [`${n}.txt`, `Company name: Company ${n}`]);
  const { accepted } = await app.upload(Object.fromEntries(files));
  const page = new AbortController();
  const response = await fetch(`${app.base}/analyses`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      instruction: 'Compare everything',
      documentIds: accepted.map((d) => d.id),
      stressTest: false,
    }),
    signal: page.signal,
  });
  expect(response.ok).toBe(true);
  while (calls < 4) await new Promise((resolve) => setTimeout(resolve, 5));
  page.abort();
  await aborted;
  await new Promise((resolve) => setTimeout(resolve, 50));
  expect(calls).toBe(4);
  await app.close();
});
