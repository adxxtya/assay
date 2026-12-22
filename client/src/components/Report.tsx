import type { Analysis } from '@assay/shared';
import { useState } from 'react';
import { toCsv, toMarkdown } from '../lib/export.ts';
import { count } from '../lib/words.ts';
import { ComparisonTable } from './ComparisonTable.tsx';
import { Interpretation } from './Interpretation.tsx';
import type { OpenSource } from './Quoted.tsx';
import { Checks, Method, Missing, Obligations } from './Sections.tsx';

export function Report({
  analysis,
  onOpen,
  onSuggestion,
}: {
  analysis: Analysis;
  onOpen: OpenSource;
  onSuggestion: (instruction: string) => void;
}) {
  if (analysis.plan.declined) {
    const { reason, suggestions } = analysis.plan.declined;
    return (
      <article className="report declined" aria-labelledby="report-title">
        <h2 id="report-title" tabIndex={-1}>
          The documents cannot answer this
        </h2>
        <p className="asked">You asked: {analysis.instruction}</p>
        <p>{reason}</p>
        <h3>These would work</h3>
        <ul className="suggestions">
          {suggestions.map((suggestion) => (
            <li key={suggestion}>
              <button type="button" onClick={() => onSuggestion(suggestion)}>
                {suggestion}
              </button>
            </li>
          ))}
        </ul>
      </article>
    );
  }

  const conflicts = analysis.comparison.filter((row) => row.verdict === 'conflict').length;
  const missingFirst = analysis.plan.views[0] === 'missing' && conflicts === 0;
  const missing = <Missing analysis={analysis} onOpen={onOpen} />;
  const comparison = <ComparisonTable analysis={analysis} onOpen={onOpen} />;
  return (
    <article className="report" aria-labelledby="report-title">
      <header className="report-head">
        <h2 id="report-title" tabIndex={-1}>
          {headline(analysis, conflicts)}
        </h2>
        <p className="asked">{analysis.instruction}</p>
        {analysis.stressTest && (
          <p className="stress">
            Stress test: false claims were planted on purpose.{' '}
            <a href="#checks">{count(analysis.rejected.length, 'claim')} rejected</a>
            {analysis.droppedFindings > 0 &&
              ` and ${count(analysis.droppedFindings, 'finding')} removed`}
            . None of them is used below.
          </p>
        )}
        <CopyButtons analysis={analysis} />
      </header>
      {analysis.notices.map((notice) => (
        <p key={notice.message} className="notice banner">
          {notice.message}
        </p>
      ))}
      {analysis.facts.length === 0 ? (
        <p className="nothing">
          Nothing in these documents matched the instruction. Try a broader one, or open a document
          to check how it was read.
        </p>
      ) : (
        <>
          {missingFirst ? missing : comparison}
          <Interpretation analysis={analysis} onOpen={onOpen} />
          {missingFirst ? comparison : missing}
          <Obligations analysis={analysis} onOpen={onOpen} />
        </>
      )}
      <Checks analysis={analysis} />
      <Method analysis={analysis} />
    </article>
  );
}

/** Counted by code, so the first line of a report is never an opinion. */
function headline(analysis: Analysis, conflicts: number): string {
  const { subjects, documents, missing } = analysis;
  const sources = count(documents.length, 'document');
  if (conflicts > 0) return `${count(conflicts, 'conflict')} across ${sources}`;
  if (subjects.length > 1) return `${count(subjects.length, 'company', 'companies')} side by side`;
  if (missing.length > 0) return `No conflicts, ${count(missing.length, 'gap')} in ${sources}`;
  return documents.length > 1 ? `No conflicts across ${sources}` : 'What this document says';
}

function CopyButtons({ analysis }: { analysis: Analysis }) {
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
