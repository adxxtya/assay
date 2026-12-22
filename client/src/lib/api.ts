import type {
  Analysis,
  AnalysisListItem,
  AnalysisRequest,
  AnalysisStreamEvent,
  ApiError,
  DocumentDetail,
  DocumentSummary,
  Health,
  SampleSet,
  StageEvent,
  UploadResponse,
} from '@assay/shared';

const UNREACHABLE = 'The server is not responding. Check that it is running, then try again.';

async function request(path: string, init?: RequestInit): Promise<Response> {
  let response: Response;
  try {
    response = await fetch(`/api${path}`, init);
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw error;
    throw new Error(UNREACHABLE);
  }
  if (response.ok) return response;
  const body = (await response.json().catch(() => null)) as Partial<ApiError> | null;
  throw new Error(body?.message ?? UNREACHABLE);
}

const getJson = async <T>(path: string, init?: RequestInit): Promise<T> =>
  (await request(path, init)).json() as Promise<T>;

/** The page is often ready a moment before the API, so give it time to start. */
async function connect(attempts = 20): Promise<Health> {
  try {
    return await getJson<Health>('/health');
  } catch (error) {
    if (attempts <= 1) throw error;
    await new Promise((resolve) => setTimeout(resolve, 500));
    return connect(attempts - 1);
  }
}

export const api = {
  connect,
  documents: () => getJson<DocumentSummary[]>('/documents'),
  document: (id: string) => getJson<DocumentDetail>(`/documents/${id}`),
  removeDocument: (id: string) => request(`/documents/${id}`, { method: 'DELETE' }),
  samples: () => getJson<SampleSet[]>('/samples'),
  loadSample: (id: string) => getJson<UploadResponse>(`/samples/${id}`, { method: 'POST' }),
  analyses: () => getJson<AnalysisListItem[]>('/analyses'),
  analysis: (id: string) => getJson<Analysis>(`/analyses/${id}`),

  upload(files: File[]): Promise<UploadResponse> {
    const form = new FormData();
    for (const file of files) form.append('files', file);
    return getJson('/documents', { method: 'POST', body: form });
  },

  /** Reports each stage as the server finishes it, then resolves with the result. */
  async analyse(
    body: AnalysisRequest,
    onStage: (event: StageEvent) => void,
    signal: AbortSignal,
  ): Promise<Analysis> {
    const response = await request('/analyses', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
      signal,
    });
    for await (const line of linesOf(response)) {
      const event = JSON.parse(line) as AnalysisStreamEvent;
      if (event.type === 'stage') onStage(event.event);
      else if (event.type === 'result') return event.analysis;
      else throw new Error(event.error.message);
    }
    throw new Error('The connection closed before the analysis finished. Run it again.');
  },
};

async function* linesOf(response: Response): AsyncGenerator<string> {
  const reader = response.body?.getReader();
  if (!reader) return;
  const decoder = new TextDecoder();
  let buffer = '';
  while (true) {
    const { done, value } = await reader.read();
    buffer += decoder.decode(value, { stream: !done });
    const lines = buffer.split('\n');
    buffer = lines.pop() ?? '';
    yield* lines.filter(Boolean);
    if (done) break;
  }
  if (buffer) yield buffer;
}
