import type { Analysis, Citation } from '@assay/shared';
import { type ReactNode, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { CopyButtons } from '../components/CopyButtons.tsx';
import { PageHead } from '../components/PageHead.tsx';
import { OpenCitation, type OpenSource } from '../components/Quoted.tsx';
import { type OpenedSource, SourcePane } from '../components/SourcePane.tsx';
import { api } from '../lib/api.ts';
import { conflictsOf } from '../lib/marks.ts';
import { Link, navigate } from '../lib/router.tsx';
import { count } from '../lib/words.ts';
import type { Workbench } from '../lib/workbench.ts';
import { NotFoundPage } from './NotFoundPage.tsx';
import { Checks } from './report/Checks.tsx';
import { Comparison } from './report/Comparison.tsx';
import { Conflicts } from './report/Conflicts.tsx';
import { Interpretation } from './report/Interpretation.tsx';
import { Overview } from './report/Overview.tsx';
import { Terms } from './report/Terms.tsx';

export interface PartProps {
  analysis: Analysis;
  onOpen: OpenSource;
}

const PARTS: {
  id: string;
  name: string;
  size?: (analysis: Analysis) => number;
  show: (props: PartProps) => ReactNode;
}[] = [
  { id: 'overview', name: 'Overview', show: Overview },
  { id: 'conflicts', name: 'Conflicts', size: (a) => conflictsOf(a).length, show: Conflicts },
  { id: 'comparison', name: 'Comparison', show: Comparison },
  { id: 'terms', name: 'Terms and gaps', show: Terms },
  { id: 'interpretation', name: 'Interpretation', show: Interpretation },
  { id: 'checks', name: 'Checks', show: Checks },
];

export function ReportPage({ id, tab, bench }: { id: string; tab: string; bench: Workbench }) {
  const known = bench.finished?.id === id ? bench.finished : null;
  const [analysis, setAnalysis] = useState<Analysis | null>(known);
  const [error, setError] = useState<string | null>(null);
  const { seen } = bench;
  useEffect(() => {
    if (known) seen();
    else api.analysis(id).then(setAnalysis, (reason: Error) => setError(reason.message));
  }, [id, known, seen]);

  const part = PARTS.find((candidate) => candidate.id === tab);
  if (error || !part) return <NotFoundPage message={error ?? 'This report has no such part.'} />;
  if (!analysis) return <p className="starting">Opening the report…</p>;
  if (analysis.plan.declined) return <Declined analysis={analysis} bench={bench} />;
  return <Report analysis={analysis} part={part} bench={bench} />;
}

const again = (analysis: Analysis, bench: Workbench, instruction = analysis.instruction) => {
  bench.setInstruction(instruction);
  bench.select(analysis.documents.map((document) => document.id));
  navigate('/');
};

function Report({
  analysis,
  part,
  bench,
}: PartOf<typeof PARTS> & { analysis: Analysis; bench: Workbench }) {
  const { source, openSource, closeSource } = useSource();
  const conflicts = conflictsOf(analysis).length;
  const Part = part.show;
  const root = `/analyses/${analysis.id}`;
  const tabs = useRef<HTMLElement>(null);
  // On a phone the tabs scroll sideways, and the open one could be out of sight.
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs because another part was opened.
  useEffect(() => {
    const current = tabs.current?.querySelector<HTMLElement>('[aria-current]');
    if (current) tabs.current?.scrollTo({ left: current.offsetLeft - current.offsetWidth });
  }, [part.id]);
  return (
    <div className="with-source" data-source={source ? 'open' : undefined}>
      <article className="report">
        <PageHead name={headline(analysis, conflicts)}>
          <p className="asked">{analysis.instruction}</p>
          <div className="report-tools">
            <CopyButtons analysis={analysis} />
            <button type="button" className="button" onClick={() => again(analysis, bench)}>
              Ask something else
            </button>
          </div>
        </PageHead>
        {analysis.stressTest && (
          <p className="stress">
            Stress test: false claims were planted on purpose.{' '}
            <Link to={`${root}/checks`} keepScroll>
              {count(analysis.rejected.length, 'claim')} rejected
            </Link>
            {analysis.droppedFindings > 0 &&
              ` and ${count(analysis.droppedFindings, 'finding')} removed`}
            . None of them is used in this report.
          </p>
        )}
        {analysis.notices.map((notice) => (
          <p key={notice.message} className="notice banner">
            {notice.message}
          </p>
        ))}
        <nav ref={tabs} className="folder-tabs" aria-label="Parts of the report">
          {PARTS.map(({ id, name, size }) => (
            <Link
              key={id}
              to={id === 'overview' ? root : `${root}/${id}`}
              keepScroll
              data-part={id}
              aria-current={id === part.id ? 'page' : undefined}
            >
              {name}
              {size && size(analysis) > 0 && <span className="tab-count">{size(analysis)}</span>}
            </Link>
          ))}
        </nav>
        <div className="folder" data-part={part.id}>
          <OpenCitation value={source?.citation ?? null}>
            {analysis.facts.length === 0 && part.id !== 'checks' ? (
              <p className="nothing">
                Nothing in these documents matched the instruction. Try a broader one, or open a
                document to check how it was read.
              </p>
            ) : (
              <Part key={part.id} analysis={analysis} onOpen={openSource} />
            )}
          </OpenCitation>
        </div>
      </article>
      {source && <SourcePane source={source} onClose={closeSource} />}
    </div>
  );
}

type PartOf<List extends readonly unknown[]> = { part: List[number] };

/** Opens a document beside the report without moving what was clicked. */
function useSource() {
  const [source, setSource] = useState<OpenedSource | null>(null);
  /** What opened the source, and how far down the window it was. */
  const trigger = useRef<{ element: HTMLElement; top: number } | null>(null);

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
  return { source, openSource, closeSource };
}

function Declined({ analysis, bench }: { analysis: Analysis; bench: Workbench }) {
  const { reason = '', suggestions = [] } = analysis.plan.declined ?? {};
  return (
    <article className="declined">
      <PageHead name="The documents cannot answer this">
        <p className="asked">You asked: {analysis.instruction}</p>
        <p>{reason}</p>
      </PageHead>
      <h2>These would work</h2>
      <ul className="suggestions">
        {suggestions.map((suggestion) => (
          <li key={suggestion}>
            <button
              type="button"
              onClick={() => {
                again(analysis, bench, suggestion);
                void bench.analyse(
                  suggestion,
                  analysis.documents.map((document) => document.id),
                );
              }}
            >
              {suggestion}
            </button>
          </li>
        ))}
      </ul>
    </article>
  );
}

/** Counted by code, so the first line of a report is never an opinion. */
function headline(analysis: Analysis, conflicts: number): string {
  const { subjects, documents, missing } = analysis;
  const sources = count(documents.length, 'document');
  if (conflicts > 0) return `${count(conflicts, 'conflict')} across ${sources}`;
  if (subjects.length > 1) return `${count(subjects.length, 'company', 'companies')} side by side`;
  if (missing.length > 0) return `No conflicts, ${count(missing.length, 'gap')} in ${sources}`;
  return documents.length > 1 ? `No conflicts across ${sources}` : 'What this document says';
}
