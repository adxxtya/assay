import {
  ClockCounterClockwiseIcon,
  FilesIcon,
  type Icon,
  ScalesIcon,
  StampIcon,
} from '@phosphor-icons/react';
import { type ReactNode, useEffect, useRef } from 'react';
import { Link, usePath } from './lib/router.tsx';
import { useWorkbench, type Workbench } from './lib/workbench.ts';
import { AnalysesPage } from './pages/AnalysesPage.tsx';
import { DeskPage } from './pages/DeskPage.tsx';
import { DocumentPage } from './pages/DocumentPage.tsx';
import { DocumentsPage } from './pages/DocumentsPage.tsx';
import { MethodPage } from './pages/MethodPage.tsx';
import { NotFoundPage } from './pages/NotFoundPage.tsx';
import { ReportPage } from './pages/ReportPage.tsx';

function pageFor(path: string, bench: Workbench): ReactNode {
  const [root = '', id, tab, ...rest] = path.split('/').filter(Boolean);
  if (rest.length > 0) return <NotFoundPage />;
  if (root === '') return <DeskPage bench={bench} />;
  if (root === 'analyses' && id)
    return <ReportPage key={id} id={id} tab={tab ?? 'overview'} bench={bench} />;
  if (tab) return <NotFoundPage />;
  if (root === 'documents' && id) return <DocumentPage key={id} id={id} bench={bench} />;
  if (id) return <NotFoundPage />;
  if (root === 'documents') return <DocumentsPage bench={bench} />;
  if (root === 'analyses') return <AnalysesPage />;
  if (root === 'method') return <MethodPage />;
  return <NotFoundPage />;
}

export function App() {
  const path = usePath();
  const bench = useWorkbench();
  // The parts of one report are one page.
  const page = path.split('/').slice(0, 3).join('/');
  const shown = useRef(page);
  useEffect(() => {
    if (shown.current === page) return;
    shown.current = page;
    document.querySelector<HTMLElement>('h1')?.focus({ preventScroll: true });
  }, [page]);

  return (
    <div className="app">
      <Rail path={path} bench={bench} />
      <main>
        {bench.error && (
          <p className="error banner" role="alert">
            {bench.error}
            <button type="button" className="text-button" onClick={bench.dismissError}>
              Dismiss
            </button>
          </p>
        )}
        {pageFor(path, bench)}
      </main>
    </div>
  );
}

const PLACES: { to: string; name: string; icon: Icon }[] = [
  { to: '/', name: 'New analysis', icon: StampIcon },
  { to: '/documents', name: 'Documents', icon: FilesIcon },
  { to: '/analyses', name: 'Past analyses', icon: ClockCounterClockwiseIcon },
  { to: '/method', name: 'How it checks', icon: ScalesIcon },
];

function Rail({ path, bench }: { path: string; bench: Workbench }) {
  const { health, documents, running, unseen, finished } = bench;
  const current = (to: string) => (to === '/' ? path === '/' : path.startsWith(to));
  return (
    <header className="rail">
      <Link to="/" className="wordmark" aria-label="Assay, start page">
        Assay
      </Link>
      <nav aria-label="Main">
        <ul>
          {PLACES.map(({ to, name, icon: Glyph }) => (
            <li key={to}>
              <Link to={to} aria-current={current(to) ? 'page' : undefined}>
                <Glyph size={20} aria-hidden="true" />
                <span>{name}</span>
                {to === '/documents' && documents && documents.length > 0 && (
                  <span className="rail-count">{documents.length}</span>
                )}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
      <div className="rail-status" aria-live="polite">
        {running && path !== '/' && <Link to="/">Analysis running</Link>}
        {unseen && finished && <Link to={`/analyses/${finished.id}`}>Your report is ready</Link>}
      </div>
      {health && (
        <p className="rail-foot">
          {health.provider === 'mock'
            ? 'Offline rules in use. Nothing leaves this machine.'
            : `Document text is sent to ${health.provider === 'openai' ? 'OpenAI' : 'Anthropic'}, for ${health.model} to read.`}
        </p>
      )}
    </header>
  );
}
