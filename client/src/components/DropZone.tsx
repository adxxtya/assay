import { ACCEPTED_EXTENSIONS } from '@assay/shared';
import { type DragEvent, type ReactNode, useRef, useState } from 'react';

export function DropZone({
  onFiles,
  busy,
  compact = false,
  children,
}: {
  onFiles: (files: File[]) => void;
  busy: boolean;
  compact?: boolean;
  children?: ReactNode;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const drop = (event: DragEvent) => {
    event.preventDefault();
    setOver(false);
    const files = [...event.dataTransfer.files];
    if (files.length > 0 && !busy) onFiles(files);
  };
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: dropping is an extra; the button inside does the same job.
    <div
      className={`dropzone${compact ? ' compact' : ''}${over ? ' over' : ''}`}
      onDragOver={(event) => {
        event.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={drop}
    >
      {children}
      <button
        type="button"
        className={compact ? 'button' : 'button primary'}
        disabled={busy}
        onClick={() => input.current?.click()}
      >
        {busy ? 'Reading files…' : compact ? 'Add documents' : 'Choose documents'}
      </button>
      <input
        ref={input}
        type="file"
        multiple
        hidden
        accept={ACCEPTED_EXTENSIONS.map((extension) => `.${extension}`).join(',')}
        onChange={(event) => {
          const files = [...(event.target.files ?? [])];
          event.target.value = '';
          if (files.length > 0) onFiles(files);
        }}
      />
    </div>
  );
}
