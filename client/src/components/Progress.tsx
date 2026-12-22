import type { DocumentSummary, StageEvent, StageId } from '@assay/shared';
import { STAGES } from '../lib/words.ts';
import { Tag } from './Tag.tsx';

const ORDER: StageId[] = ['plan', 'extract', 'verify', 'compare', 'interpret'];

/** Shows only what the server has reported. Nothing here runs on a timer. */
export function Progress({
  events,
  documents,
}: {
  events: StageEvent[];
  documents: DocumentSummary[];
}) {
  const stateOf = (stage: StageId) => {
    const own = events.filter((event) => event.stage === stage);
    if (own.length === 0) return 'waiting';
    if (stage !== 'extract') return own.at(-1)?.status ?? 'waiting';
    const open = own.filter((event) => event.status === 'running').length;
    return own.length - open === open ? 'done' : 'running';
  };
  return (
    <ol id="progress" className="progress" aria-label="Progress">
      {ORDER.map((stage) => {
        const latest = events.filter((event) => event.stage === stage && !event.documentId).at(-1);
        const perDocument = new Map(
          events
            .filter((event) => event.stage === stage && event.documentId)
            .map((event) => [event.documentId, event]),
        );
        return (
          <li key={stage} data-state={stateOf(stage)}>
            <span className="progress-name">{STAGES[stage]}</span>
            {latest && <span className="quiet">{latest.detail}</span>}
            {perDocument.size > 0 && (
              <ul>
                {[...perDocument].map(([id, event]) => (
                  <li key={id} data-state={event.status}>
                    <Tag letter={documents.find((document) => document.id === id)?.tag ?? '?'} />
                    <span className="quiet">{event.detail}</span>
                  </li>
                ))}
              </ul>
            )}
          </li>
        );
      })}
    </ol>
  );
}
