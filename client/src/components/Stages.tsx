import type { StageEvent, StageId } from '@assay/shared';
import { STAGES } from '../lib/words.ts';

const ORDER: StageId[] = ['plan', 'extract', 'verify', 'compare', 'interpret'];

/** Shows only what the server has reported. Nothing here runs on a timer. */
export function Stages({ events }: { events: StageEvent[] }) {
  const stateOf = (stage: StageId) => {
    const own = events.filter((event) => event.stage === stage);
    if (own.length === 0) return 'waiting';
    if (stage !== 'extract') return own.at(-1)?.status ?? 'waiting';
    const open = own.filter((event) => event.status === 'running').length;
    return own.length - open === open ? 'done' : 'running';
  };
  return (
    <ol className="stages" aria-label="Progress">
      {ORDER.map((stage) => {
        const latest = events.filter((event) => event.stage === stage && !event.documentId).at(-1);
        return (
          <li key={stage} data-state={stateOf(stage)}>
            {STAGES[stage]}
            {latest && <span className="quiet">{latest.detail}</span>}
          </li>
        );
      })}
    </ol>
  );
}
