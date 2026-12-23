import type { AnalysisListItem, DocumentSummary } from '@assay/shared';
import { useEffect, useState } from 'react';
import { DeleteButton } from '../components/DeleteButton.tsx';
import { DropZone } from '../components/DropZone.tsx';
import { PageHead } from '../components/PageHead.tsx';
import { Refusals } from '../components/Refusals.tsx';
import { Tag } from '../components/Tag.tsx';
import { api } from '../lib/api.ts';
import { Link } from '../lib/router.tsx';
import { count, dateTime, KINDS, readAs } from '../lib/words.ts';
import type { Workbench } from '../lib/workbench.ts';

export function DocumentsPage({ bench }: { bench: Workbench }) {
  const { documents, uploading } = bench;
  const [analyses, setAnalyses] = useState<AnalysisListItem[]>([]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: deleting a document deletes analyses too.
  useEffect(() => {
    api.analyses().then(setAnalyses, () => {});
  }, [documents]);

  return (
    <>
      <PageHead name="Documents">
        <p>
          The text of every file you have added. The files themselves were discarded once they had
          been read.
        </p>
      </PageHead>
      <Refusals files={bench.rejected} onDismiss={bench.dismissRejected} />
      {documents && documents.length > 0 && (
        <table className="ledger documents">
          <thead>
            <tr>
              <th scope="col">Document</th>
              <th scope="col">Type</th>
              <th scope="col">Read as</th>
              <th scope="col">Used in</th>
              <th scope="col">Added</th>
              <th scope="col">
                <span className="sr-only">Delete</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {documents.map((document) => (
              <DocumentRow
                key={document.id}
                document={document}
                uses={
                  analyses.filter((analysis) =>
                    analysis.documents.some((used) => used.id === document.id),
                  ).length
                }
                onDelete={() => bench.remove(document.id)}
              />
            ))}
          </tbody>
        </table>
      )}
      {documents?.length === 0 && (
        <p className="nothing">
          Nothing here yet. Add files below, or start with a{' '}
          <Link to="/">made-up set of documents</Link>.
        </p>
      )}
      <DropZone busy={uploading} onFiles={bench.upload}>
        <p>Or drop them here. PDF, text, Markdown, CSV, PNG and JPEG, up to 10 MB each.</p>
      </DropZone>
    </>
  );
}

function DocumentRow({
  document,
  uses,
  onDelete,
}: {
  document: DocumentSummary;
  uses: number;
  onDelete: () => void;
}) {
  return (
    <tr>
      <th scope="row">
        <span className="ledger-name">
          <Tag letter={document.tag} />
          <Link to={`/documents/${document.id}`}>{document.name}</Link>
        </span>
        {document.notices.map((notice) => (
          <span key={notice.code} className="notice">
            {notice.message}
          </span>
        ))}
      </th>
      <td>{KINDS[document.kind]}</td>
      <td>{readAs(document)}</td>
      <td>{uses === 0 ? 'Not used yet' : count(uses, 'analysis', 'analyses')}</td>
      <td>{dateTime(document.createdAt)}</td>
      <td className="ledger-action">
        <DeleteButton name={document.name} onDelete={onDelete} />
      </td>
    </tr>
  );
}
