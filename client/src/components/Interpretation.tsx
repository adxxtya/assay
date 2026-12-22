import type { Analysis } from '@assay/shared';
import { count, listOf, SEVERITIES } from '../lib/words.ts';
import { Evidence, type OpenSource } from './Quoted.tsx';

/** Everything in here was written by a model. It looks different so it reads different. */
export function Interpretation({ analysis, onOpen }: { analysis: Analysis; onOpen: OpenSource }) {
  const { summary, findings, droppedFindings } = analysis;
  if (summary.length === 0 && findings.length === 0) return null;
  const citationsFor = (ids: string[]) =>
    ids.flatMap((id) => {
      const fact = analysis.facts.find((candidate) => candidate.id === id);
      return fact ? [{ id, label: fact.label, citation: fact.citation }] : [];
    });
  const letterOf = (id: string) =>
    analysis.documents.find((document) => document.id === id)?.tag ?? '?';

  return (
    <section className="interpretation" aria-labelledby="interpretation-title">
      <header>
        <h3 id="interpretation-title">Interpretation</h3>
        <p>
          {analysis.provider === 'mock'
            ? 'Written by offline rules standing in for an AI model.'
            : `Written by AI (${analysis.model}).`}{' '}
          It was given the checked facts, never the documents
          {droppedFindings > 0 &&
            `, and ${count(droppedFindings, 'statement')} with no valid source ${droppedFindings === 1 ? 'was' : 'were'} removed`}
          .
        </p>
      </header>
      <div className="summary">
        {summary.map((line) => (
          <p key={line.text}>{line.text}</p>
        ))}
      </div>
      <ul className="findings">
        {findings.map((finding) => (
          <li key={finding.id}>
            <h4>
              {finding.title}
              {finding.severity !== 'info' && (
                <span className={`severity ${finding.severity}`}>
                  {SEVERITIES[finding.severity]}
                </span>
              )}
            </h4>
            <p>{finding.explanation}</p>
            {finding.derivedFigures.length > 0 && (
              <p className="derived">Worked out, not quoted: {listOf(finding.derivedFigures)}</p>
            )}
            <Evidence
              citations={citationsFor(finding.factIds)}
              letterOf={letterOf}
              onOpen={onOpen}
            />
          </li>
        ))}
      </ul>
    </section>
  );
}
