import type { SampleSet } from '@assay/shared';
import { DropZone } from './DropZone.tsx';

export function Samples({
  samples,
  busy,
  onLoad,
}: {
  samples: SampleSet[];
  busy: boolean;
  onLoad: (sample: SampleSet) => void;
}) {
  return (
    <ul className="samples">
      {samples.map((sample) => (
        <li key={sample.id}>
          <button type="button" disabled={busy} onClick={() => onLoad(sample)}>
            <strong>{sample.title}</strong>
            <span>{sample.description}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}

export function Welcome({
  samples,
  busy,
  onFiles,
  onLoad,
}: {
  samples: SampleSet[];
  busy: boolean;
  onFiles: (files: File[]) => void;
  onLoad: (sample: SampleSet) => void;
}) {
  return (
    <div className="welcome">
      <h1>
        See where documents disagree, and <mark>the exact line</mark> that says so.
      </h1>
      <DropZone busy={busy} onFiles={onFiles}>
        <p>
          Drop PDFs, scans, spreadsheets or text files here. Up to 10 at a time, 10 MB each. Only
          the text is kept, not the files.
        </p>
      </DropZone>
      <section aria-labelledby="samples-title">
        <h2 id="samples-title">Or try a set of made-up documents</h2>
        <Samples samples={samples} busy={busy} onLoad={onLoad} />
      </section>
    </div>
  );
}
