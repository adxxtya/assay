import type { Segment } from '@assay/shared';
import { useDocument } from '../lib/documents.ts';
import { type Mark, type Marks, paint } from '../lib/marks.ts';

const LINES_SHOWN = 44;

/**
 * A document's own words, small, laid out like the kind of paper they came from.
 * With marks, it shows where an analysis found its values.
 */
export function Sheet({ documentId, marks }: { documentId: string; marks?: Marks }) {
  const { document } = useDocument(documentId);
  const Line = document?.format === 'csv' ? TableRow : TextLine;
  return (
    <span
      className="sheet"
      aria-hidden="true"
      data-loading={document ? undefined : true}
      data-look={document?.format === 'csv' ? 'table' : document?.kind}
    >
      {document?.segments.slice(0, LINES_SHOWN).map((segment, index) => (
        <Line
          key={segment.ordinal}
          segment={segment}
          first={index === 0}
          marks={marks?.get(segment.ordinal) ?? []}
        />
      ))}
    </span>
  );
}

interface LineProps {
  segment: Segment;
  first: boolean;
  marks: Mark[];
}

/** A title, a section heading, a field with its value, or running text. */
function TextLine({ segment: { text }, first, marks }: LineProps) {
  const heading = /^(Section )?\d+[.:] /.test(text);
  const colon = first || heading ? -1 : text.slice(0, 40).indexOf(':');
  const role = first ? 'title' : heading ? 'heading' : colon > 0 ? 'field' : 'prose';
  return (
    <span className="sheet-line" data-role={role}>
      {colon > 0 && (
        <span className="sheet-label">
          <Painted text={text} marks={marks} to={colon + 1} />
        </span>
      )}
      <Painted text={text} marks={marks} from={colon + 1} />
    </span>
  );
}

/** Rows arrive as "Item: Revenue | FY2025: 4,580,000". The heading is already at the top. */
function TableRow({ segment: { text }, first, marks }: LineProps) {
  const cells = [...text.matchAll(/(?:^| \| )([^|]*?)(?= \| |$)/g)].map((match) => {
    const end = match.index + match[0].length;
    const start = end - (match[1]?.length ?? 0);
    return { start: first ? start : text.indexOf(':', start) + 1 || start, end };
  });
  return (
    <span className="sheet-line sheet-row" data-role={first ? 'title' : undefined}>
      {cells.map(({ start, end }) => (
        <span key={start}>
          <Painted text={text} marks={marks} from={start} to={end} />
        </span>
      ))}
    </span>
  );
}

function Painted({
  text,
  marks,
  from = 0,
  to = text.length,
}: {
  text: string;
  marks: Mark[];
  from?: number;
  to?: number;
}) {
  const inside = marks
    .map((mark) => ({
      ...mark,
      start: Math.max(0, mark.start - from),
      end: Math.min(to, mark.end) - from,
    }))
    .filter((mark) => mark.end > mark.start);
  return paint(text.slice(from, to), inside).map(({ at, text: piece, tone }) => (
    <span key={at} data-tone={tone ?? undefined}>
      {piece}
    </span>
  ));
}
