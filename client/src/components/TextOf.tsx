import type { Citation, DocumentDetail } from '@assay/shared';
import type { RefObject } from 'react';

/** A document's lines with their numbers, and the cited words marked. */
export function TextOf({
  document,
  citation,
  markRef,
}: {
  document: DocumentDetail;
  citation: Citation | null;
  /** Set to the first marked words. */
  markRef?: RefObject<HTMLElement | null>;
}) {
  return (
    <ol className="text">
      {document.segments.map((segment, index) => {
        const span = citation?.spans.find((candidate) => candidate.ordinal === segment.ordinal);
        const newPage =
          segment.page !== null && segment.page !== document.segments[index - 1]?.page;
        return (
          <li key={segment.ordinal} data-cited={span ? true : undefined}>
            {newPage && (document.pageCount ?? 0) > 1 && (
              <span className="page-break">Page {segment.page}</span>
            )}
            <span className="line-number">{segment.line}</span>
            <span className="line">
              {span ? (
                <>
                  {segment.text.slice(0, span.start)}
                  <mark
                    key={`${span.start}-${span.end}`}
                    ref={span.ordinal === citation?.segmentStart ? markRef : undefined}
                  >
                    {segment.text.slice(span.start, span.end)}
                  </mark>
                  {segment.text.slice(span.end)}
                </>
              ) : (
                segment.text
              )}
            </span>
          </li>
        );
      })}
    </ol>
  );
}
