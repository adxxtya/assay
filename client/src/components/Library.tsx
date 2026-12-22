import type { DocumentSummary } from '@assay/shared';
import { useState } from 'react';
import { count, KINDS } from '../lib/words.ts';
import { DropZone } from './DropZone.tsx';
import type { OpenSource } from './Quoted.tsx';
import { Tag } from './Tag.tsx';

interface LibraryProps {
  documents: DocumentSummary[];
  selected: Set<string>;
  busy: boolean;
  onToggle: (id: string) => void;
  onUpload: (files: File[]) => void;
  onRemove: (id: string) => void;
  onSelectAll: (all: boolean) => void;
  onOpen: OpenSource;
}

export function Library(props: LibraryProps) {
  const { documents, selected, busy } = props;
  const [listed, setListed] = useState(true);
  const all = selected.size === documents.length;
  return (
    <section className="library" aria-labelledby="library-title">
      <div className="library-head">
        <h2 id="library-title">Documents</h2>
        <p className="quiet">
          {selected.size} of {documents.length} selected
        </p>
      </div>
      <DropZone compact busy={busy} onFiles={props.onUpload} />
      <div className="library-actions">
        <button type="button" className="text-button quiet" onClick={() => props.onSelectAll(!all)}>
          {all ? 'Select none' : 'Select all'}
        </button>
        <button
          type="button"
          className="text-button quiet narrow-only"
          aria-expanded={listed}
          onClick={() => setListed(!listed)}
        >
          {listed ? 'Hide list' : 'Show list'}
        </button>
      </div>
      <ul className="document-list" data-listed={listed}>
        {documents.map((document) => (
          <LibraryItem key={document.id} document={document} {...props} />
        ))}
      </ul>
    </section>
  );
}

function LibraryItem({
  document,
  selected,
  onToggle,
  onRemove,
  onOpen,
}: LibraryProps & { document: DocumentSummary }) {
  const [confirming, setConfirming] = useState(false);
  const facts = [
    KINDS[document.kind],
    document.pageCount && document.format === 'pdf' ? count(document.pageCount, 'page') : null,
    document.ocrConfidence === null ? null : `read by OCR, ${document.ocrConfidence}% sure`,
  ].filter(Boolean);
  return (
    <li className="document">
      <input
        type="checkbox"
        checked={selected.has(document.id)}
        onChange={() => onToggle(document.id)}
        aria-label={`Include document ${document.tag}, ${document.name}`}
      />
      <Tag letter={document.tag} />
      <div className="document-body">
        <button
          type="button"
          className="document-name clamp"
          title={document.name}
          onClick={() => onOpen(document.id, null)}
        >
          {document.name}
        </button>
        <p className="quiet">{facts.join(', ')}</p>
        {document.notices.map((notice) => (
          <p key={notice.code} className="notice">
            {notice.message}
          </p>
        ))}
        {confirming && (
          <div className="confirm" role="alertdialog" aria-label={`Delete ${document.name}`}>
            <p>This erases its text and every analysis that used it.</p>
            <button type="button" className="button danger" onClick={() => onRemove(document.id)}>
              Delete
            </button>
            <button type="button" className="button" onClick={() => setConfirming(false)}>
              Keep
            </button>
          </div>
        )}
      </div>
      {!confirming && (
        <button
          type="button"
          className="icon-button"
          onClick={() => setConfirming(true)}
          aria-label={`Delete ${document.name}`}
        >
          <svg viewBox="0 0 16 16" aria-hidden="true">
            <path d="M4 4l8 8M12 4l-8 8" />
          </svg>
        </button>
      )}
    </li>
  );
}
