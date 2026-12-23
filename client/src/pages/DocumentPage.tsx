import type { AnalysisListItem } from '@assay/shared';
import { useEffect, useState } from 'react';
import { DeleteButton } from '../components/DeleteButton.tsx';
import { PageHead } from '../components/PageHead.tsx';
import { Tag } from '../components/Tag.tsx';
import { TextOf } from '../components/TextOf.tsx';
import { api } from '../lib/api.ts';
import { useDocument } from '../lib/documents.ts';
import { Link, navigate } from '../lib/router.tsx';
import { count, dateTime, KINDS, METHODS, outcomeOf } from '../lib/words.ts';
import type { Workbench } from '../lib/workbench.ts';
import { NotFoundPage } from './NotFoundPage.tsx';

/** One document as it was read, line by line, which is what every citation points at. */
export function DocumentPage({ id, bench }: { id: string; bench: Workbench }) {
  const { document, error } = useDocument(id);
  const [uses, setUses] = useState<AnalysisListItem[]>([]);
  useEffect(() => {
    api.analyses().then(
      (all) => setUses(all.filter((item) => item.documents.some((used) => used.id === id))),
      () => {},
    );
  }, [id]);

  if (error) return <NotFoundPage message={error} />;
  if (!document) return <p className="starting">Opening…</p>;
  return (
    <>
      <PageHead
        name={document.name}
        title={
          <span className="title-with-tag">
            <Tag letter={document.tag} /> {document.name}
          </span>
        }
      />
      <div className="reader">
        <section className="paper" aria-label="Document text">
          <TextOf document={document} citation={null} />
        </section>
        <aside className="reader-side" aria-label="About this document">
          <dl>
            <dt>Type</dt>
            <dd>{KINDS[document.kind]}</dd>
            <dt>How it was read</dt>
            <dd>
              {METHODS[document.format]}
              {document.ocrConfidence !== null &&
                `. The reader was ${document.ocrConfidence}% sure of the words.`}
            </dd>
            <dt>Length</dt>
            <dd>
              {count(document.segmentCount, 'line')}
              {document.pageCount ? `, ${count(document.pageCount, 'page')}` : ''}
            </dd>
            <dt>Added</dt>
            <dd>{dateTime(document.createdAt)}</dd>
            <dt>Fingerprint of the file</dt>
            <dd className="mono">{document.sha256.slice(0, 16)}</dd>
          </dl>
          {document.notices.map((notice) => (
            <p key={notice.code} className="notice">
              {notice.message}
            </p>
          ))}
          <h2>Used in</h2>
          {uses.length === 0 ? (
            <p className="quiet">No analysis yet.</p>
          ) : (
            <ul className="uses">
              {uses.map((item) => (
                <li key={item.id}>
                  <Link to={`/analyses/${item.id}`}>{item.instruction}</Link>
                  <span className="quiet">{outcomeOf(item)}</span>
                </li>
              ))}
            </ul>
          )}
          <DeleteButton
            name={document.name}
            label="Delete document"
            onDelete={async () => {
              if (await bench.remove(id)) navigate('/documents');
            }}
          />
        </aside>
      </div>
    </>
  );
}
