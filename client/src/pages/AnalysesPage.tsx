import type { AnalysisListItem } from '@assay/shared';
import { useEffect, useState } from 'react';
import { PageHead } from '../components/PageHead.tsx';
import { Tag } from '../components/Tag.tsx';
import { api } from '../lib/api.ts';
import { Link } from '../lib/router.tsx';
import { dateTime, outcomeOf } from '../lib/words.ts';

export function AnalysesPage() {
  const [items, setItems] = useState<AnalysisListItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    api.analyses().then(setItems, (reason: Error) => setError(reason.message));
  }, []);
  return (
    <>
      <PageHead name="Past analyses">
        <p>Each one stays until a document it used is deleted.</p>
      </PageHead>
      {error && <p className="error">{error}</p>}
      {items?.length === 0 && (
        <p className="nothing">
          Nothing yet. <Link to="/">Start an analysis</Link> and it will be kept here.
        </p>
      )}
      {items && items.length > 0 && (
        <ul className="history">
          {items.map((item) => (
            <li key={item.id}>
              <span
                className="history-outcome"
                data-conflict={Boolean(item.conflicts)}
                data-declined={item.status === 'declined'}
              >
                {outcomeOf(item)}
              </span>
              <div>
                <Link to={`/analyses/${item.id}`}>{item.instruction}</Link>
                <ul className="history-documents" aria-label="Documents">
                  {item.documents.map((document) => (
                    <li key={document.id}>
                      <Tag letter={document.tag} /> {document.name}
                    </li>
                  ))}
                </ul>
              </div>
              <span className="quiet">
                {dateTime(item.createdAt)}
                {item.stressTest && <span>Stress test</span>}
              </span>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
