import type { Analysis } from '@assay/shared';
import { Evidence } from '../../components/Quoted.tsx';
import { count, listOf, SEVERITIES } from '../../lib/words.ts';
import type { PartProps } from '../ReportPage.tsx';

/** Words that came from a document keep their colour, even inside someone else's sentence. */
function markQuotes(text: string, factIds: string[], analysis: Analysis) {
  const values = analysis.facts
    .filter((fact) => factIds.includes(fact.id))
    .map((fact) => fact.value)
    .sort((a, b) => b.length - a.length);
  if (values.length === 0) return text;
  const pattern = values.map((value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|');
  return text.split(new RegExp(`(${pattern})`)).map((part, index) =>
    index % 2 === 1 ? (
      // biome-ignore lint/suspicious/noArrayIndexKey: the parts of a fixed sentence never reorder.
      <span key={index} className="quoted-text">
        {part}
      </span>
    ) : (
      part
    ),
  );
}

/** Everything in here was written by a model. It looks different so it reads different. */
export function Interpretation({ analysis, onOpen }: PartProps) {
  const { summary, findings, droppedFindings } = analysis;
  if (summary.length === 0 && findings.length === 0) {
    return <p className="nothing">Nothing was written about these facts.</p>;
  }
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
        <h2 id="interpretation-title">Interpretation</h2>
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
            <h3>
              {finding.title}
              {finding.severity !== 'info' && (
                <span className={`severity ${finding.severity}`}>
                  {SEVERITIES[finding.severity]} importance
                </span>
              )}
            </h3>
            <p>{markQuotes(finding.explanation, finding.factIds, analysis)}</p>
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
