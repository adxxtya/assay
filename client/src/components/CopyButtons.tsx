import type { Analysis } from '@assay/shared';
import { CopyIcon } from '@phosphor-icons/react';
import { useState } from 'react';
import { toCsv, toMarkdown } from '../lib/export.ts';

export function CopyButtons({ analysis }: { analysis: Analysis }) {
  const [status, setStatus] = useState('');
  const copy = async (name: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setStatus(`${name} copied`);
    } catch {
      setStatus('The browser blocked copying. Allow clipboard access and try again.');
    }
  };
  return (
    <div className="copy">
      <button type="button" className="button" onClick={() => copy('Report', toMarkdown(analysis))}>
        <CopyIcon size={18} aria-hidden="true" />
        Copy report
      </button>
      <button type="button" className="button" onClick={() => copy('Table', toCsv(analysis))}>
        Copy table as CSV
      </button>
      <button
        type="button"
        className="button"
        onClick={() => copy('JSON', JSON.stringify(analysis, null, 2))}
      >
        Copy JSON
      </button>
      <span role="status" className="quiet">
        {status}
      </span>
    </div>
  );
}
