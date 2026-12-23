import type { SampleSet } from '@assay/shared';

export function SampleSets({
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
            <span className="sample-about">{sample.description}</span>
            <span className="sample-files">
              {sample.files.map((file) => (
                <span key={file}>{file} </span>
              ))}
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}
