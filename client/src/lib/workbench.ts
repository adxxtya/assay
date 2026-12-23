import type {
  Analysis,
  DocumentSummary,
  Health,
  SampleSet,
  StageEvent,
  UploadRejection,
  UploadResponse,
} from '@assay/shared';
import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from './api.ts';
import { forget } from './documents.ts';
import { navigate } from './router.tsx';

export type Workbench = ReturnType<typeof useWorkbench>;

/** What every page shares: the documents, the question being asked and the run in progress. */
export function useWorkbench() {
  const [health, setHealth] = useState<Health | null>(null);
  const [samples, setSamples] = useState<SampleSet[]>([]);
  const [documents, setDocuments] = useState<DocumentSummary[] | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [rejected, setRejected] = useState<UploadRejection[]>([]);
  const [uploading, setUploading] = useState(false);
  const [instruction, setInstruction] = useState('');
  const [stressTest, setStressTest] = useState(false);
  const [events, setEvents] = useState<StageEvent[]>([]);
  const [running, setRunning] = useState(false);
  /** The last run's result, kept so its page opens at once. */
  const [finished, setFinished] = useState<Analysis | null>(null);
  /** Finished while another page was open, and not looked at yet. */
  const [unseen, setUnseen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const run = useRef<AbortController | null>(null);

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

  const stop = () => {
    run.current?.abort();
    run.current = null;
    setRunning(false);
  };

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

  async function analyse(text: string, documentIds: string[]): Promise<void> {
    stop();
    const controller = new AbortController();
    run.current = controller;
    setError(null);
    setEvents([]);
    setUnseen(false);
    setRunning(true);
    try {
      const onStage = (event: StageEvent) =>
        !controller.signal.aborted && setEvents((current) => [...current, event]);
      const request = { instruction: text, documentIds, stressTest };
      const analysis = await api.analyse(request, onStage, controller.signal);
      if (controller.signal.aborted) return;
      setFinished(analysis);
      // Someone reading another page is told, not moved.
      if (window.location.pathname === '/') navigate(`/analyses/${analysis.id}`);
      else setUnseen(true);
    } catch (reason) {
      if (!controller.signal.aborted) fail(reason);
    } finally {
      if (run.current === controller) stop();
    }
  }

  return {
    health,
    samples,
    documents,
    selected,
    rejected,
    uploading,
    instruction,
    stressTest,
    events,
    running,
    finished,
    unseen,
    error,
    setInstruction,
    setStressTest,
    analyse,
    stop,
    seen: useCallback(() => setUnseen(false), []),
    dismissError: () => setError(null),
    dismissRejected: () => setRejected([]),
    upload: (files: File[]) => receive(api.upload(files), false),
    select: (ids: string[]) => setSelected(new Set(ids)),
    toggle: (id: string) =>
      setSelected((current) =>
        current.has(id)
          ? new Set([...current].filter((other) => other !== id))
          : new Set([...current, id]),
      ),

    loadSample(sample: SampleSet): Promise<void> {
      stop();
      setInstruction(sample.instruction);
      return receive(api.loadSample(sample.id), true);
    },

    /** Resolves to whether it went. */
    async remove(id: string): Promise<boolean> {
      // A run may be reading this document, and its result could not be kept.
      if (running && selected.has(id)) stop();
      try {
        await api.removeDocument(id);
        forget(id);
        setFinished(null);
        setUnseen(false);
        setSelected((current) => new Set([...current].filter((other) => other !== id)));
        setDocuments(await api.documents());
        return true;
      } catch (reason) {
        fail(reason);
        return false;
      }
    },
  };
}
