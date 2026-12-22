import type { UploadRejection } from '@assay/shared';
import { count } from '../lib/words.ts';

/** Files that were turned away, each with the reason and what to do about it. */
export function Refusals({
  files,
  onDismiss,
}: {
  files: UploadRejection[];
  onDismiss: () => void;
}) {
  if (files.length === 0) return null;
  return (
    <section className="refusals" aria-live="polite">
      <div className="block-head">
        <h2>{count(files.length, 'file')} not added</h2>
        <button type="button" className="text-button" onClick={onDismiss}>
          Dismiss
        </button>
      </div>
      <dl>
        {files.map((file) => (
          <div key={`${file.name}${file.code}`}>
            <dt>{file.name}</dt>
            <dd>{file.message}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
