import type {
  Analysis,
  Citation,
  DocumentSummary,
  Health,
  SampleSet,
  StageEvent,
  UploadRejection,
  UploadResponse,
} from '@assay/shared';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Composer } from './components/Composer.tsx';
import { History } from './components/History.tsx';
import { Library } from './components/Library.tsx';
import { Progress } from './components/Progress.tsx';
import { OpenCitation } from './components/Quoted.tsx';
import { Refusals } from './components/Refusals.tsx';
import { Report } from './components/Report.tsx';
import { type OpenedSource, SourcePane } from './components/SourcePane.tsx';
import { Samples, Welcome } from './components/Welcome.tsx';
import { api } from './lib/api.ts';

export function App() {
  const [health, setHealth] = useState<Health | null>(null);
  const [samples, setSamples] = useState<SampleSet[]>([]);
  const [documents, setDocuments] = useState<DocumentSummary[] | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [rejected, setRejected] = useState<UploadRejection[]>([]);
  const [uploading, setUploading] = useState(false);
  const [instruction, setInstruction] = useState('');
  const [stressTest, setStressTest] = useState(false);
  const [events, setEvents] = useState<StageEvent[]>([]);
  const [run, setRun] = useState<AbortController | null>(null);
  const [analysis, setAnalysis] = useState<Analysis | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [source, setSource] = useState<OpenedSource | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  /** The action whose result belongs on screen. Starting another one cancels it. */
  const current = useRef<AbortController | null>(null);
  /** What opened the source, and how far down the window it was. */
  const trigger = useRef<{ element: HTMLElement; top: number } | null>(null);

  const fail = useCallback((reason: unknown) => {
    setError(reason instanceof Error ? reason.message : 'Something went wrong. Try again.');
  }, []);

  useEffect(() => {
    api
      .connect()
      .then((status) => {
        setHealth(status);
        return Promise.all([api.samples(), api.documents()]);
      })
      .then(([sets, existing]) => {
        setSamples(sets);
        setDocuments(existing);
        setSelected(new Set(existing.map((document) => document.id)));
      })
      .catch(fail);
  }, [fail]);

  const openSource = useCallback((documentId: string, citation: Citation | null) => {
    const element = document.activeElement;
    trigger.current =
      element instanceof HTMLElement ? { element, top: element.getBoundingClientRect().top } : null;
    setSource({ documentId, citation });
  }, []);
  const closeSource = useCallback(() => {
    setSource(null);
    trigger.current?.element.focus({ preventScroll: true });
  }, []);

  // Opening a source changes the width of the report. Keep what was clicked where it was.
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs because the source changed.
  useLayoutEffect(() => {
    if (!trigger.current?.element.isConnected) return;
    const { element, top } = trigger.current;
    window.scrollBy(0, element.getBoundingClientRect().top - top);
    element.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [source]);

  // The composer can fill a small screen, so bring what it started into view.
  const running = run !== null;
  useEffect(() => {
    if (running) document.getElementById('progress')?.scrollIntoView({ block: 'nearest' });
  }, [running]);
  const analysisId = analysis?.id;
  useEffect(() => {
    if (!analysisId) return;
    const title = document.getElementById('report-title');
    title?.scrollIntoView({ block: 'start' });
    title?.focus({ preventScroll: true });
  }, [analysisId]);

  function begin(): AbortController {
    current.current?.abort();
    current.current = new AbortController();
    setRun(null);
    setSource(null);
    setError(null);
    return current.current;
  }

  async function receive(incoming: Promise<UploadResponse>, only: boolean): Promise<void> {
    setUploading(true);
    setError(null);
    try {
      const result = await incoming;
      const added = [...result.accepted, ...result.duplicates].map((document) => document.id);
      setRejected(result.rejected);
      setDocuments(await api.documents());
      setSelected((current) => new Set(only ? added : [...current, ...added]));
    } catch (reason) {
      fail(reason);
    } finally {
      setUploading(false);
    }
  }

  async function loadSample(sample: SampleSet): Promise<void> {
    begin();
    setAnalysis(null);
    setInstruction(sample.instruction);
    await receive(api.loadSample(sample.id), true);
  }

  async function remove(id: string): Promise<void> {
    // A run may be reading this document, and its result could not be kept.
    if (running && selected.has(id)) begin();
    try {
      await api.removeDocument(id);
      setDocuments(await api.documents());
      setSelected((current) => new Set([...current].filter((other) => other !== id)));
      if (source?.documentId === id) setSource(null);
      if (analysis?.documents.some((document) => document.id === id)) setAnalysis(null);
    } catch (reason) {
      fail(reason);
    }
  }

  async function analyse(text = instruction): Promise<void> {
    const controller = begin();
    setRun(controller);
    setEvents([]);
    setAnalysis(null);
    try {
      const request = { instruction: text, documentIds: [...selected], stressTest };
      const onStage = (event: StageEvent) => setEvents((current) => [...current, event]);
      const result = await api.analyse(request, onStage, controller.signal);
      if (!controller.signal.aborted) setAnalysis(result);
    } catch (reason) {
      if (!controller.signal.aborted) fail(reason);
    } finally {
      if (current.current === controller) setRun(null);
    }
  }

  async function reopen(id: string): Promise<void> {
    const { signal } = begin();
    try {
      const past = await api.analysis(id);
      if (signal.aborted) return;
      setAnalysis(past);
      setInstruction(past.instruction);
      setStressTest(past.stressTest);
      setSelected(new Set(past.documents.map((document) => document.id)));
    } catch (reason) {
      if (!signal.aborted) fail(reason);
    }
  }

  const empty = documents !== null && documents.length === 0;
  return (
    <div className="app" data-source={source ? 'open' : undefined}>
      <header className="masthead">
        <p className="wordmark">Assay</p>
        {health && (
          <p className="quiet">
            {health.provider === 'mock'
              ? 'Working offline, nothing leaves this machine'
              : `Using ${health.model}`}
          </p>
        )}
        <button type="button" className="button" onClick={() => setHistoryOpen(true)}>
          Past analyses
        </button>
      </header>

      {error && (
        <p className="error banner" role="alert">
          {error}
          <button type="button" className="text-button" onClick={() => setError(null)}>
            Dismiss
          </button>
        </p>
      )}

      {!documents && !error && <p className="quiet starting">Starting…</p>}

      {empty && (
        <main>
          <Welcome
            samples={samples}
            busy={uploading}
            onFiles={(files) => receive(api.upload(files), false)}
            onLoad={loadSample}
          />
          <Refusals files={rejected} onDismiss={() => setRejected([])} />
        </main>
      )}

      {documents && !empty && (
        <div className="desk">
          {source && <SourcePane source={source} onClose={closeSource} />}
          <div className="side">
            <Library
              documents={documents}
              selected={selected}
              busy={uploading}
              onToggle={(id) => setSelected((current) => toggled(current, id))}
              onUpload={(files) => receive(api.upload(files), false)}
              onRemove={remove}
              onSelectAll={(all) =>
                setSelected(new Set(all ? documents.map((document) => document.id) : []))
              }
              onOpen={openSource}
            />
            <details className="more-samples">
              <summary>Sample sets</summary>
              <Samples samples={samples} busy={uploading} onLoad={loadSample} />
            </details>
          </div>
          <main>
            <h1 className="sr-only">Analyse documents</h1>
            <Refusals files={rejected} onDismiss={() => setRejected([])} />
            <Composer
              instruction={instruction}
              stressTest={stressTest}
              selectedCount={selected.size}
              running={running}
              loading={uploading}
              showExamples={!analysis}
              onInstruction={setInstruction}
              onStressTest={setStressTest}
              onRun={() => analyse()}
              onStop={() => run?.abort()}
            />
            {running && <Progress events={events} documents={documents} />}
            <OpenCitation value={source?.citation ?? null}>
              {analysis && (
                <Report
                  key={analysis.id}
                  analysis={analysis}
                  onOpen={openSource}
                  onSuggestion={(text) => {
                    setInstruction(text);
                    void analyse(text);
                  }}
                />
              )}
            </OpenCitation>
          </main>
        </div>
      )}

      {historyOpen && <History onPick={reopen} onClose={() => setHistoryOpen(false)} />}
    </div>
  );
}

function toggled(current: Set<string>, id: string): Set<string> {
  return current.has(id)
    ? new Set([...current].filter((other) => other !== id))
    : new Set([...current, id]);
}
