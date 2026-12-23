import type { Analysis, Fact } from '@assay/shared';
import { Quoted } from '../../components/Quoted.tsx';
import { Sheet } from '../../components/Sheet.tsx';
import { Tag } from '../../components/Tag.tsx';
import { amountOf, groupValues } from '../../lib/collate.ts';
import { conflictsOf, marksOf } from '../../lib/marks.ts';
import { Link } from '../../lib/router.tsx';
import { isShared, type TableRow, toTable } from '../../lib/table.ts';
import { count, listOf } from '../../lib/words.ts';
import type { PartProps } from '../ReportPage.tsx';
import { Missing } from './Terms.tsx';

/** The whole report at a glance: where it looked, what it found, what it could not. */
export function Overview({ analysis, onOpen }: PartProps) {
  const root = `/analyses/${analysis.id}`;
  const { facts, rejected, missing, summary } = analysis;
  const obligations = facts.filter((fact) => fact.category === 'obligation').length;
  const refused = rejected.length;
  return (
    <>
      <MarkedSheets analysis={analysis} onOpen={onOpen} />
      <div className="overview">
        <div>
          {conflictsOf(analysis).length > 0 ? (
            <Disagreements analysis={analysis} onOpen={onOpen} />
          ) : analysis.subjects.length > 1 ? (
            <Figures analysis={analysis} onOpen={onOpen} />
          ) : (
            <Stated analysis={analysis} onOpen={onOpen} />
          )}
        </div>
        <div className="overview-side">
          {missing.length > 0 && <Missing analysis={analysis} onOpen={onOpen} />}
          <section>
            <h2>What was checked</h2>
            <p>
              {count(facts.length, 'value')} found word for word in{' '}
              {analysis.documents.length === 1 ? 'the document' : 'their documents'}
              {refused > 0 && `, and ${count(refused, 'claim')} refused`}.{' '}
              <Link to={`${root}/checks`}>See the checks</Link>
            </p>
            {obligations > 0 && (
              <p>
                {count(obligations, 'obligation')} noted.{' '}
                <Link to={`${root}/terms`}>See dates and duties</Link>
              </p>
            )}
          </section>
        </div>
      </div>
      {summary.length > 0 && (
        <section className="machine" aria-labelledby="summary-title">
          <h2 id="summary-title">In a few words</h2>
          <p className="machine-by">
            {analysis.provider === 'mock'
              ? 'Written by offline rules standing in for an AI model.'
              : `Written by AI (${analysis.model}).`}{' '}
            <Link to={`${root}/interpretation`}>Read the interpretation</Link>
          </p>
          {summary.map((line) => (
            <p key={line.text}>{line.text}</p>
          ))}
        </section>
      )}
    </>
  );
}

function MarkedSheets({ analysis, onOpen }: PartProps) {
  return (
    <ul className="marked" aria-label="Documents, with the words that were used marked">
      {analysis.documents.map((document) => {
        const marks = marksOf(analysis, document.id);
        const used = analysis.facts.filter((fact) => fact.citation.documentId === document.id);
        const disputed = [...marks.values()].flat().filter((mark) => mark.conflict).length;
        return (
          <li key={document.id}>
            <button type="button" onClick={() => onOpen(document.id, null)}>
              <Sheet documentId={document.id} marks={marks} />
              <span className="marked-name">
                <Tag letter={document.tag} />
                <span className="clamp">{document.name}</span>
              </span>
            </button>
            <p className="quiet">
              {document.failed ? 'Not read in full. ' : ''}
              {count(used.length, 'value')} used
              {disputed > 0 && <span className="disputed">, {disputed} in dispute</span>}
            </p>
          </li>
        );
      })}
    </ul>
  );
}

const letterOf = (analysis: Analysis, fact: Fact) =>
  analysis.documents.find((document) => document.id === fact.citation.documentId)?.tag ?? '?';

function Disagreements({ analysis, onOpen }: PartProps) {
  const facts = new Map(analysis.facts.map((fact) => [fact.id, fact]));
  return (
    <section aria-labelledby="disagree-title">
      <h2 id="disagree-title">Where they disagree</h2>
      <ul className="disagreements">
        {conflictsOf(analysis).map((row) => {
          const stated = row.cells.flatMap((cell) =>
            cell.factIds.flatMap((id) => facts.get(id) ?? []),
          );
          return (
            <li key={row.key}>
              <h3>
                <Link to={`/analyses/${analysis.id}/conflicts#${encodeURIComponent(row.key)}`}>
                  {row.label}
                  {row.period && ` ${row.period}`}
                </Link>
              </h3>
              <ul className="sides">
                {groupValues(stated).map((group) => (
                  <li key={group[0]?.normalized}>
                    {group.map((fact) => (
                      <Tag key={fact.id} letter={letterOf(analysis, fact)} />
                    ))}
                    {group[0] && (
                      <Quoted
                        citation={group[0].citation}
                        letter={letterOf(analysis, group[0])}
                        onOpen={onOpen}
                      >
                        {group[0].value}
                      </Quoted>
                    )}
                  </li>
                ))}
              </ul>
              {row.note && <p className="red-note">{row.note}</p>}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

const MAX_FIGURES = 4;

/** Different companies are not in conflict, so their figures are drawn to one scale instead. */
function Figures({ analysis, onOpen }: PartProps) {
  const rows = toTable(analysis).flatMap((row) => {
    const read = row.cells.flatMap(({ facts: [fact] }) => {
      const amount = fact && fact.valueType === 'money' && amountOf(fact);
      return amount ? [{ fact, ...amount }] : [];
    });
    const comparable =
      isShared(row) && read.length > 1 && read.every(({ unit }) => unit === read[0]?.unit);
    return comparable ? [{ row, read }] : [];
  });
  if (rows.length === 0) return <Stated analysis={analysis} onOpen={onOpen} />;
  return (
    <section aria-labelledby="figures-title">
      <h2 id="figures-title">Figures to one scale</h2>
      {rows.slice(0, MAX_FIGURES).map(({ row, read }) => {
        const amounts = read.map(({ amount }) => amount);
        // Zero is always on the scale, so a loss runs the other way.
        const low = Math.min(0, ...amounts);
        const range = Math.max(0, ...amounts) - low || 1;
        return (
          <div key={row.key} className="bars">
            <h3>
              {row.label} {row.period}
            </h3>
            <ul>
              {read.map(({ fact, amount }) => (
                <li key={fact.id}>
                  <Tag letter={letterOf(analysis, fact)} />
                  <span className="bar-track">
                    <span
                      className="bar"
                      data-loss={amount < 0 || undefined}
                      style={{
                        width: `${(Math.abs(amount) / range) * 100}%`,
                        marginLeft: `${((Math.min(0, amount) - low) / range) * 100}%`,
                      }}
                    />
                  </span>
                  <Quoted
                    citation={fact.citation}
                    letter={letterOf(analysis, fact)}
                    onOpen={onOpen}
                  >
                    {fact.value}
                  </Quoted>
                </li>
              ))}
            </ul>
          </div>
        );
      })}
    </section>
  );
}

const MAX_STATED = 8;

function Stated({ analysis, onOpen }: PartProps) {
  const rows = toTable(analysis).filter((row) => row.category !== 'obligation');
  const first = (row: TableRow) => row.cells.flatMap((cell) => cell.facts)[0];
  return (
    <section aria-labelledby="stated-title">
      <h2 id="stated-title">What they say</h2>
      <dl className="stated">
        {rows.slice(0, MAX_STATED).map((row) => {
          const fact = first(row);
          const letters = row.cells
            .filter((cell) => cell.facts.length > 0)
            .map((cell) => analysis.documents.find(({ id }) => id === cell.documentId)?.tag ?? '?');
          return (
            fact && (
              <div key={row.key}>
                <dt>
                  {row.label} {row.period}
                </dt>
                <dd>
                  <Quoted
                    citation={fact.citation}
                    letter={letterOf(analysis, fact)}
                    onOpen={onOpen}
                  >
                    {fact.value}
                  </Quoted>{' '}
                  <span className="quiet">in {listOf(letters)}</span>
                </dd>
              </div>
            )
          );
        })}
      </dl>
      {rows.length > MAX_STATED && (
        <Link to={`/analyses/${analysis.id}/comparison`}>See all {rows.length} fields</Link>
      )}
    </section>
  );
}
