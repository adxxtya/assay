import { TrashIcon } from '@phosphor-icons/react';
import { useState } from 'react';

/** Asks once more in place, because this cannot be undone. */
export function DeleteButton({
  name,
  label,
  onDelete,
}: {
  name: string;
  /** Shown beside the icon where there is room. */
  label?: string;
  onDelete: () => void;
}) {
  const [asking, setAsking] = useState(false);
  if (!asking) {
    return (
      <button
        type="button"
        className={label ? 'button' : 'icon-button'}
        aria-label={label ? undefined : `Delete ${name}`}
        onClick={() => setAsking(true)}
      >
        <TrashIcon size={18} aria-hidden="true" />
        {label}
      </button>
    );
  }
  return (
    <div className="confirm" role="alertdialog" aria-label={`Delete ${name}`}>
      <p>This erases its text and every analysis that used it.</p>
      <button type="button" className="button danger" onClick={onDelete}>
        Delete
      </button>
      <button type="button" className="button" onClick={() => setAsking(false)}>
        Keep
      </button>
    </div>
  );
}
