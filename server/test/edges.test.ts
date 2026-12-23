import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { DatabaseSync } from 'node:sqlite';
import { PDFDocument } from 'pdf-lib';
import { describe, expect, test } from 'vitest';
import { Database } from '../src/db/database.ts';
import { extract, WORKER_OPTIONS } from '../src/extract/index.ts';
import { validateFile } from '../src/intake/validate.ts';
import { startApp } from './helpers.ts';

const withHost = (base: string, host: string) =>
  new Promise<number>((resolve, reject) => {
    request(`${base}/health`, { headers: { host } }, (response) => {
      response.resume();
      resolve(response.statusCode ?? 0);
    })
      .on('error', reject)
      .end();
  });

test('a foreign Host header is refused', async () => {
  const app = await startApp();
  expect(await withHost(app.base, 'localhost:4000')).toBe(200);
  expect(await withHost(app.base, 'evil.example')).toBe(403);
  expect(await withHost(app.base, 'localhost.evil.example')).toBe(403);
  await app.close();
});

test('headers, body size, history and erasure', async () => {
  const app = await startApp();
  const health = await fetch(`${app.base}/health`);
  expect(health.headers.get('content-security-policy')).toContain("default-src 'self'");
  expect((await app.post('/analyses', { instruction: 'x'.repeat(20_000) })).status).toBe(413);
  const { accepted } = await app.upload({ 'a.txt': 'Company name: Alpha' });
  const analysis = await app.analyse(
    'Compare everything',
    accepted.map((d) => d.id),
  );
  const history = await (await fetch(`${app.base}/analyses`)).json();
  expect(history).toMatchObject([
    { id: analysis.id, conflicts: 0, documents: [{ tag: 'A', name: 'a.txt' }] },
  ]);
  expect(app.database.get('PRAGMA secure_delete')).toEqual({ secure_delete: 1 });
  await app.close();
});

test('upload limits are enforced and explained', async () => {
  const app = await startApp();
  const send = async (files: [string, number][]) => {
    const form = new FormData();
    for (const [name, size] of files)
      form.append('files', new Blob([new Uint8Array(size).fill(65)]), name);
    const response = await fetch(`${app.base}/documents`, { method: 'POST', body: form });
    return [response.status, ((await response.json()) as { code?: string }).code];
  };
  expect(await send([['big.txt', 10 * 1024 * 1024 + 1]])).toEqual([413, 'too_large']);
  expect(
    await send(Array.from({ length: 11 }, (_, i) => [`${i}.txt`, i + 1] as [string, number])),
  ).toEqual([413, 'too_many_files']);
  await app.close();
});

test('the same file twice in one upload is one document, and no duplicate notice', async () => {
  const app = await startApp();
  const result = await app.upload({ 'a.txt': 'Company name: Acme', 'b.txt': 'Company name: Acme' });
  expect([result.accepted.length, result.duplicates.length]).toEqual([1, 0]);
  expect((await fetch(`${app.base}/documents/nope`)).status).toBe(400);
  expect(
    (
      await fetch(`${app.base}/documents/2f1e6a3e-7d1c-4b58-9a53-0c5d8a1f7b11`, {
        method: 'DELETE',
      })
    ).status,
  ).toBe(404);
  await app.close();
});

describe('size limits', () => {
  test('a file over 10 MB', () => {
    expect(() => validateFile('a.txt', new Uint8Array(10 * 1024 * 1024 + 1).fill(65))).toThrow(
      expect.objectContaining({ code: 'too_large' }),
    );
  });
  test('more than 2 million characters of text', async () => {
    await expect(extract('text', new Uint8Array(2_000_001).fill(65), 30_000)).rejects.toMatchObject(
      {
        code: 'too_much_text',
      },
    );
  });
  test('only 200 pages of a PDF are read, and it says so', async () => {
    const pdf = await PDFDocument.create();
    for (let i = 0; i < 201; i++) pdf.addPage().drawText(`page ${i + 1}`);
    const { segments, notices } = await extract('pdf', await pdf.save(), 30_000);
    expect(segments).toHaveLength(200);
    expect(notices.map((n) => n.code)).toContain('pages_skipped');
  });
});

test('a database from another schema version is not opened', () => {
  const file = `${tmpdir()}/assay-v99-${process.pid}-${Date.now()}.db`;
  const raw = new DatabaseSync(file);
  raw.exec('PRAGMA user_version = 99');
  raw.close();
  expect(() => new Database(file)).toThrow(/db:reset/);
});

test('a database from the first version gains the conflict count and keeps its rows', () => {
  const file = `${tmpdir()}/assay-v1-${process.pid}-${Date.now()}.db`;
  const raw = new DatabaseSync(file);
  raw.exec('CREATE TABLE analyses (id TEXT); PRAGMA user_version = 1');
  raw.exec("INSERT INTO analyses VALUES ('kept')");
  raw.close();
  const database = new Database(file);
  expect(database.all('SELECT id, conflicts FROM analyses')).toEqual([
    { id: 'kept', conflicts: null },
  ]);
  database.close();
});

test('a parser gets no credentials and a limited heap', () => {
  expect(WORKER_OPTIONS).toEqual({
    resourceLimits: { maxOldGenerationSizeMb: 512 },
    env: {},
    execArgv: [],
  });
});
