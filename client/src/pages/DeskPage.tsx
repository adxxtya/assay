import type { Citation, DocumentSummary, Fact } from '@assay/shared';
import { Collation } from '../components/Collation.tsx';
import { Docket } from '../components/Docket.tsx';
import { DropZone } from '../components/DropZone.tsx';
import { PageHead } from '../components/PageHead.tsx';
import { Refusals } from '../components/Refusals.tsx';
import { SampleSets } from '../components/SampleSets.tsx';
import { Sheet } from '../components/Sheet.tsx';
import { Tag } from '../components/Tag.tsx';
import { Link } from '../lib/router.tsx';
import { readAs } from '../lib/words.ts';
import type { Workbench } from '../lib/workbench.ts';

/** Where an analysis starts: the documents on the desk, and what to look for in them. */
export function DeskPage({ bench }: { bench: Workbench }) {
  const { documents, samples, uploading, rejected } = bench;
  if (!documents) return <p className="starting">{bench.error ? '' : 'Starting…'}</p>;
  if (documents.length === 0) return <FirstVisit bench={bench} />;

  const all = bench.selected.size === documents.length;
  return (
    <>
      <PageHead name="New analysis" title="Check these documents against each other" />
      <Refusals files={rejected} onDismiss={bench.dismissRejected} />
      <div className="desk">
        <section className="tray" aria-labelledby="tray-title">
          <div className="tray-head">
            <h2 id="tray-title">
              {bench.selected.size} of {documents.length} selected
            </h2>
            <button
              type="button"
              className="text-button"
              onClick={() => bench.select(all ? [] : documents.map((document) => document.id))}
            >
              {all ? 'Select none' : 'Select all'}
            </button>
          </div>
          <ul className="sheets">
            {documents.map((document) => (
              <DeskSheet key={document.id} document={document} bench={bench} />
            ))}
            <li>
              <DropZone compact busy={uploading} onFiles={bench.upload} />
            </li>
          </ul>
        </section>
        <Docket bench={bench} />
      </div>
      <details className="more-samples">
        <summary>Use a made-up set of documents instead</summary>
        <SampleSets samples={samples} busy={uploading} onLoad={bench.loadSample} />
      </details>
    </>
  );
}

function DeskSheet({ document, bench }: { document: DocumentSummary; bench: Workbench }) {
  const progress = bench.running
    ? bench.events.filter((event) => event.documentId === document.id).at(-1)
    : undefined;
  return (
    <li className="desk-sheet" data-state={progress?.status}>
      <label className="sheet-pick">
        <input
          type="checkbox"
          checked={bench.selected.has(document.id)}
          disabled={bench.running}
          onChange={() => bench.toggle(document.id)}
          aria-label={`Include document ${document.tag}, ${document.name}`}
        />
        <Sheet documentId={document.id} />
      </label>
      <div className="desk-sheet-name">
        <Tag letter={document.tag} />
        <Link to={`/documents/${document.id}`} title={document.name}>
          {document.name}
        </Link>
      </div>
      <p className="quiet">{progress?.detail ?? readAs(document)}</p>
      {document.notices.map((notice) => (
        <p key={notice.code} className="notice">
          {notice.message}
        </p>
      ))}
    </li>
  );
}

const EXAMPLE_DOCUMENTS = [
  { id: 'a', tag: 'A', name: 'application-form.pdf' },
  { id: 'd', tag: 'D', name: 'trade-licence.png' },
].map((document) => ({
  ...document,
  kind: 'other' as const,
  format: 'text' as const,
  failed: false,
}));
const example = (documentId: string, value: string, locator: string) =>
  ({
    id: documentId,
    value,
    normalized: value.replace(/-/g, ''),
    valueType: 'identifier',
    citation: { documentId, locator } as Citation,
  }) as Fact;
const EXAMPLE = [
  example('a', 'TL-2024-08871', 'page 1, line 11'),
  example('d', 'TL-2024-08817', 'page 1, line 4'),
];

function FirstVisit({ bench }: { bench: Workbench }) {
  const { samples, uploading, rejected } = bench;
  const applicant = samples[0];
  return (
    <>
      <div className="opening">
        <div>
          <PageHead name="New analysis" title="See exactly where documents disagree" />
          <DropZone busy={uploading} onFiles={bench.upload}>
            <p>
              Or drop them here: PDFs, scans, spreadsheets or text, up to 10 at a time and 10 MB
              each. Only the text is kept.
            </p>
          </DropZone>
        </div>
        <figure className="opening-example">
          <Collation
            facts={EXAMPLE}
            documents={EXAMPLE_DOCUMENTS}
            onOpen={() => applicant && bench.loadSample(applicant)}
          />
          <figcaption>
            Two digits swapped between a form and a licence, from the first set below.
          </figcaption>
        </figure>
      </div>
      <Refusals files={rejected} onDismiss={bench.dismissRejected} />
      <section aria-labelledby="samples-title">
        <h2 id="samples-title">Try it on a made-up set</h2>
        <SampleSets samples={samples} busy={uploading} onLoad={bench.loadSample} />
      </section>
    </>
  );
}
