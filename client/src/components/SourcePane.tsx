import type { Citation, DocumentDetail, Segment } from '@assay/shared';
import { useEffect, useRef, useState } from 'react';
import { api } from '../lib/api.ts';
import { count, KINDS } from '../lib/words.ts';
import { Tag } from './Tag.tsx';

export interface OpenedSource {
  documentId: string;
  citation: Citation | null;
}

/** The document as it was read, open at the words being cited. */
export function SourcePane({ source, onClose }: { source: OpenedSource; onClose: () => void }) {
  const { documentId, citation } = source;
  const [document, setDocument] = useState<DocumentDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const mark = useRef<HTMLElement>(null);
  const loaded = document?.id === documentId;

  useEffect(() => {
    let current = true;
    setError(null);
    api
      .document(documentId)
      .then((detail) => current && setDocument(detail))
      .catch((reason: Error) => current && setError(reason.message));
    return () => {
      current = false;
    };
  }, [documentId]);

  useEffect(() => {
    if (!loaded || !citation) return;
    const page = mark.current?.closest('.page');
    if (!mark.current || !page) return;
    // Not scrollIntoView, which would move the report behind the pane as well.
    const [target, frame] = [mark.current.getBoundingClientRect(), page.getBoundingClientRect()];
    page.scrollTop += target.top - frame.top - (frame.height - target.height) / 2;
  }, [loaded, citation]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: focus follows each new source, not only the first.
  useEffect(() => {
    heading.current?.focus({ preventScroll: true });
    const onKey = (event: KeyboardEvent) => event.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [source, onClose]);

  return (
    <aside className="source" aria-labelledby="source-title">
      <header>
        {loaded && <Tag letter={document.tag} />}
        <div>
          <h2 id="source-title" ref={heading} tabIndex={-1}>
            {loaded ? document.name : 'Opening document…'}
          </h2>
          {loaded && (
            <p className="quiet">
              {citation
                ? `Cited at ${citation.locator}`
                : `${KINDS[document.kind]}, ${count(document.segmentCount, 'line')}`}
            </p>
          )}
        </div>
        <button type="button" className="icon-button" onClick={onClose} aria-label="Close document">
          <svg viewBox="0 0 16 16" aria-hidden="true">
            <path d="M4 4l8 8M12 4l-8 8" />
          </svg>
        </button>
      </header>
      {error && <p className="error">{error}</p>}
      {loaded && (
        // biome-ignore lint/a11y/noNoninteractiveTabindex: a scrolling region needs to be reachable by keyboard.
        <section className="page" aria-label="Document text" tabIndex={0}>
          <ol>
            {document.segments.map((segment, index) => {
              const span = citation?.spans.find(
                (candidate) => candidate.ordinal === segment.ordinal,
              );
              const newPage =
                segment.page !== null && segment.page !== document.segments[index - 1]?.page;
              return (
                <li key={segment.ordinal} data-cited={span ? true : undefined}>
                  {newPage && (document.pageCount ?? 0) > 1 && (
                    <span className="page-break">Page {segment.page}</span>
                  )}
                  <span className="line-number">{segment.line}</span>
                  <Line
                    segment={segment}
                    span={span}
                    markRef={span && span.ordinal === citation?.segmentStart ? mark : null}
                  />
                </li>
              );
            })}
          </ol>
        </section>
      )}
    </aside>
  );
}

function Line({
  segment,
  span,
  markRef,
}: {
  segment: Segment;
  span: Citation['spans'][number] | undefined;
  markRef: React.RefObject<HTMLElement | null> | null;
}) {
  if (!span) return <span className="line">{segment.text}</span>;
  return (
    <span className="line">
      {segment.text.slice(0, span.start)}
      <mark ref={markRef} key={`${span.start}-${span.end}`}>
        {segment.text.slice(span.start, span.end)}
      </mark>
      {segment.text.slice(span.end)}
    </span>
  );
}
