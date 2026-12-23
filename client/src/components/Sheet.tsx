import { useDocument } from '../lib/documents.ts';
import { type Marks, paint } from '../lib/marks.ts';

const LINES_SHOWN = 44;

/** A document's own words, small. With marks, it shows where an analysis found its values. */
export function Sheet({ documentId, marks }: { documentId: string; marks?: Marks }) {
  const { document } = useDocument(documentId);
  return (
    <span className="sheet" aria-hidden="true" data-loading={document ? undefined : true}>
      {document?.segments.slice(0, LINES_SHOWN).map((segment) => (
        <span key={segment.ordinal} className="sheet-line">
          {paint(segment.text, marks?.get(segment.ordinal) ?? []).map(({ at, text, tone }) => (
            <span key={at} data-tone={tone ?? undefined}>
              {text}
            </span>
          ))}
        </span>
      ))}
    </span>
  );
}
