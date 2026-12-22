import type { AddressInfo } from 'node:net';
import type { Analysis, AnalysisStreamEvent, Segment, UploadResponse } from '@assay/shared';
import { createApp } from '../src/app.ts';
import { loadConfig } from '../src/config.ts';
import { Database } from '../src/db/database.ts';
import { mockProvider } from '../src/llm/mock/index.ts';
import type { AnalysisProvider } from '../src/llm/provider.ts';

export const segmentsOf = (...lines: string[]): Segment[] =>
  lines.map((text, ordinal) => ({ ordinal, page: null, line: ordinal + 1, text }));

/** The real application on a real port with a real, empty database. */
export async function startApp(
  provider: AnalysisProvider = mockProvider,
  environment: Record<string, string> = {},
) {
  const config = loadConfig({
    DATABASE_PATH: ':memory:',
    RATE_LIMIT_PER_MINUTE: '1000',
    ...environment,
  });
  const database = new Database(config.databasePath);
  const server = createApp(config, database, provider).listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api`;

  const upload = async (files: Record<string, string | Uint8Array>): Promise<UploadResponse> => {
    const form = new FormData();
    for (const [name, content] of Object.entries(files)) {
      form.append('files', new Blob([content as string | Uint8Array<ArrayBuffer>]), name);
    }
    return (
      await fetch(`${base}/documents`, { method: 'POST', body: form })
    ).json() as Promise<UploadResponse>;
  };
  const post = (path: string, body: unknown = {}, headers: Record<string, string> = {}) =>
    fetch(base + path, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...headers },
      body: JSON.stringify(body),
    });
  const stream = async (
    instruction: string,
    documentIds: string[],
    stressTest = false,
  ): Promise<AnalysisStreamEvent[]> => {
    const response = await post('/analyses', { instruction, documentIds, stressTest });
    return (await response.text())
      .trim()
      .split('\n')
      .map((line) => JSON.parse(line) as AnalysisStreamEvent);
  };
  const analyse = async (...request: Parameters<typeof stream>): Promise<Analysis> => {
    const last = (await stream(...request)).at(-1);
    if (last?.type !== 'result') throw new Error(`No result: ${JSON.stringify(last)}`);
    return last.analysis;
  };
  const sample = async (id: string) =>
    (await post(`/samples/${id}`)).json() as Promise<UploadResponse>;
  const close = async () => {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
    database.close();
  };
  return { base, database, upload, post, stream, analyse, sample, close };
}
