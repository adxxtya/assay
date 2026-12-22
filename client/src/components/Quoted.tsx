import type { Citation } from '@assay/shared';
import { createContext, type ReactNode, useContext } from 'react';

export type OpenSource = (documentId: string, citation: Citation | null) => void;

/** The citation whose source is on screen, so the value it belongs to can say so. */
export const OpenCitation = createContext<Citation | null>(null);

/** Text lifted from a document. Highlighted, and opens the place it came from. */
export function Quoted({
  citation,
  letter,
  onOpen,
  children,
}: {
  citation: Citation;
  letter: string;
  onOpen: OpenSource;
  children: ReactNode;
}) {
  const open = useContext(OpenCitation) === citation;
  return (
    <button
      type="button"
      className="quoted"
      aria-current={open || undefined}
      onClick={() => onOpen(citation.documentId, citation)}
      title={`Document ${letter}, ${citation.locator}`}
    >
      <span className="quoted-text">{children}</span>
      <span className="sr-only">
        . Show in document {letter}, {citation.locator}
      </span>
    </button>
  );
}

/** Small links from an interpretation to each fact it relies on. */
export function Evidence({
  citations,
  letterOf,
  onOpen,
}: {
  citations: { id: string; label: string; citation: Citation }[];
  letterOf: (documentId: string) => string;
  onOpen: OpenSource;
}) {
  const open = useContext(OpenCitation);
  const oneField = new Set(citations.map(({ label }) => label)).size === 1;
  return (
    <ul className="evidence" aria-label="Sources">
      {citations.map(({ id, label, citation }) => (
        <li key={id}>
          <button
            type="button"
            aria-current={open === citation || undefined}
            onClick={() => onOpen(citation.documentId, citation)}
            title={citation.quote}
          >
            <span className="tag">{letterOf(citation.documentId)}</span>
            <span>{oneField ? citation.locator : `${label}, ${citation.locator}`}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}
