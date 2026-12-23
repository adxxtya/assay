import { ACCEPTED_EXTENSIONS } from '@assay/shared';
import { FilePlusIcon } from '@phosphor-icons/react';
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
      className={compact ? 'dropzone compact' : 'dropzone'}
      data-over={over || undefined}
      onDragOver={(event) => {
        event.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={drop}
    >
      <button
        type="button"
        className={compact ? 'dropzone-fill' : 'button primary'}
        disabled={busy}
        onClick={() => input.current?.click()}
      >
        <FilePlusIcon size={compact ? 28 : 20} aria-hidden="true" />
        {busy ? 'Reading files…' : compact ? 'Add documents' : 'Choose documents'}
      </button>
      {children}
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
