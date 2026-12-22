import type { AnalysisListItem } from '@assay/shared';
import { useEffect, useRef, useState } from 'react';
import { api } from '../lib/api.ts';
import { count, dateTime } from '../lib/words.ts';

const namesOf = ([first = '', ...rest]: string[]) =>
  rest.length > 0 ? `${first} and ${count(rest.length, 'other')}` : first;

export function History({
  onPick,
  onClose,
}: {
  onPick: (id: string) => void;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [items, setItems] = useState<AnalysisListItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    dialog.current?.showModal();
    api.analyses().then(setItems, (reason: Error) => setError(reason.message));
  }, []);

  return (
    <dialog ref={dialog} className="history" onClose={onClose} aria-labelledby="history-title">
      <header>
        <h2 id="history-title">Past analyses</h2>
        <button type="button" className="button" onClick={() => dialog.current?.close()}>
          Close
        </button>
      </header>
      {error && <p className="error">{error}</p>}
      {items?.length === 0 && (
        <p className="nothing">Nothing yet. Each analysis you run is kept here.</p>
      )}
      <ul>
        {items?.map((item) => (
          <li key={item.id}>
            <button
              type="button"
              onClick={() => {
                onPick(item.id);
                dialog.current?.close();
              }}
            >
              <strong>{item.instruction}</strong>
              <span className="quiet">
                {dateTime(item.createdAt)}, {namesOf(item.documentNames)}
                {item.status === 'declined' && ', not answerable'}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </dialog>
  );
}
