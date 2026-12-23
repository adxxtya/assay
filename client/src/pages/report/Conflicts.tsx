import type { Fact, Finding, Severity } from '@assay/shared';
import { useEffect } from 'react';
import { Collation } from '../../components/Collation.tsx';
import { conflictsOf } from '../../lib/marks.ts';
import { SEVERITIES } from '../../lib/words.ts';
import type { PartProps } from '../ReportPage.tsx';

const ORDER: Severity[] = ['high', 'medium', 'low', 'info'];

/** Each conflict laid out for reading by eye, the most important first. */
export function Conflicts({ analysis, onOpen }: PartProps) {
  useEffect(() => {
    const { hash } = window.location;
    if (hash) document.getElementById(decodeURIComponent(hash.slice(1)))?.scrollIntoView();
  }, []);

  const facts = new Map(analysis.facts.map((fact) => [fact.id, fact]));
  const conflicts = conflictsOf(analysis)
    .map((row) => {
      const ids = row.cells.flatMap((cell) => cell.factIds);
      const finding = analysis.findings.find(
        (candidate) =>
          candidate.kind === 'discrepancy' && candidate.factIds.every((id) => ids.includes(id)),
      );
      return { row, finding, stated: ids.flatMap((id) => facts.get(id) ?? []) };
    })
    .sort(
      (a, b) =>
        ORDER.indexOf(a.finding?.severity ?? 'info') - ORDER.indexOf(b.finding?.severity ?? 'info'),
    );
  if (conflicts.length === 0) {
    return <p className="nothing">No two values for the same thing disagree.</p>;
  }
  return (
    <>
      <p className="conflicts-note">
        What differs is worked out by code. The advice under each one was written by{' '}
        {analysis.provider === 'mock'
          ? 'offline rules standing in for an AI model'
          : `AI (${analysis.model})`}
        .
      </p>
      <ul className="conflicts">
        {conflicts.map(({ row, finding, stated }) => (
          <li key={row.key} id={row.key}>
            <h2>
              {row.label}
              {row.period && ` ${row.period}`}
            </h2>
            {row.note && <p className="red-note">{row.note}</p>}
            <Collation facts={stated} documents={analysis.documents} onOpen={onOpen} />
            {finding && (
              <p className="machine-line">
                <strong>{SEVERITIES[finding.severity]} importance.</strong>{' '}
                {advice(finding, row.note, stated)}
              </p>
            )}
          </li>
        ))}
      </ul>
    </>
  );
}

/** The values and how they differ are already on show, so sentences that repeat them are left out. */
function advice(finding: Finding, note: string | null, stated: Fact[]): string {
  const sentences = finding.explanation.split(/(?<=[.!?])\s+(?=[\p{Lu}“])/u);
  const fresh = sentences.filter(
    (sentence) =>
      !note?.includes(sentence) && !stated.some((fact) => sentence.includes(fact.value)),
  );
  return (fresh.length > 0 ? fresh : sentences).join(' ');
}
