import type { Citation } from '@assay/shared';
import { XIcon } from '@phosphor-icons/react';
import { useEffect, useRef } from 'react';
import { useDocument } from '../lib/documents.ts';
import { Link } from '../lib/router.tsx';
import { count, KINDS } from '../lib/words.ts';
import { Tag } from './Tag.tsx';
import { TextOf } from './TextOf.tsx';

export interface OpenedSource {
  documentId: string;
  citation: Citation | null;
}

/** The document as it was read, open at the words being cited. */
export function SourcePane({ source, onClose }: { source: OpenedSource; onClose: () => void }) {
  const { documentId, citation } = source;
  const { document, error } = useDocument(documentId);
  const heading = useRef<HTMLHeadingElement>(null);
  const mark = useRef<HTMLElement>(null);
  const loaded = document !== null;

  useEffect(() => {
    if (!loaded || !citation) return;
    const page = mark.current?.closest('.source-text');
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
        {document && <Tag letter={document.tag} />}
        <div>
          <h2 id="source-title" ref={heading} tabIndex={-1}>
            {document ? document.name : 'Opening document…'}
          </h2>
          {document && (
            <p className="quiet">
              {citation
                ? `Cited at ${citation.locator}. `
                : `${KINDS[document.kind]}, ${count(document.segmentCount, 'line')}. `}
              <Link to={`/documents/${documentId}`}>Open its page</Link>
            </p>
          )}
        </div>
        <button type="button" className="icon-button" onClick={onClose} aria-label="Close document">
          <XIcon size={18} aria-hidden="true" />
        </button>
      </header>
      {error && <p className="error">{error}</p>}
      {document && (
        // biome-ignore lint/a11y/noNoninteractiveTabindex: a scrolling region needs to be reachable by keyboard.
        <section className="source-text" aria-label="Document text" tabIndex={0}>
          <TextOf document={document} citation={citation} markRef={mark} />
        </section>
      )}
    </aside>
  );
}
