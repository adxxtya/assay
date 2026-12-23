import type { Analysis, Fact } from '@assay/shared';
import { Fragment, useState } from 'react';
import { type OpenSource, Quoted } from '../../components/Quoted.tsx';
import { Tag } from '../../components/Tag.tsx';
import { isShared, outcome, type TableRow, toTable } from '../../lib/table.ts';
import { CATEGORIES } from '../../lib/words.ts';
import type { PartProps } from '../ReportPage.tsx';

type Filter = 'conflicts' | 'shared' | 'all';

export function Comparison({ analysis, onOpen }: PartProps) {
  const rows = toTable(analysis);
  const groups: Record<Filter, TableRow[]> = {
    conflicts: rows.filter((row) => row.verdict === 'conflict'),
    shared: rows.filter(isShared),
    all: rows,
  };
  const [filter, setFilter] = useState<Filter>(() => {
    const wantsConflicts = analysis.plan.views[0] === 'discrepancies';
    if (wantsConflicts && groups.conflicts.length > 0) return 'conflicts';
    return analysis.plan.views.includes('key_values') || groups.shared.length === 0
      ? 'all'
      : 'shared';
  });
  const filters: [Filter, string][] = [
    ['conflicts', 'Conflicts'],
    ['shared', 'In several documents'],
    ['all', 'Everything'],
  ];
  const byCategory = Map.groupBy(groups[filter], (row) => row.category);
  // Different companies are not judged against each other, so there may be nothing to report.
  const judged = groups[filter].some((row) => row.verdict !== 'single');
  const single = analysis.documents.length === 1;
  const columns = analysis.documents.length + (judged ? 2 : 1);

  return (
    <section className="comparison" aria-labelledby="comparison-title">
      <div className="block-head">
        <h2 id="comparison-title">{single ? 'Key values' : 'Side by side'}</h2>
        {!single && (
          <fieldset className="filter">
            <legend className="sr-only">Rows to show</legend>
            {filters.map(([id, name]) => (
              <label key={id}>
                <input
                  type="radio"
                  name="comparison-filter"
                  checked={filter === id}
                  onChange={() => setFilter(id)}
                />
                <span>
                  {name} {groups[id].length}
                </span>
              </label>
            ))}
          </fieldset>
        )}
      </div>
      {groups[filter].length === 0 ? (
        <p className="nothing">
          {filter === 'conflicts'
            ? 'No two values for the same thing disagree.'
            : 'No field appears in more than one document.'}
        </p>
      ) : (
        // biome-ignore lint/a11y/noNoninteractiveTabindex: a wide table scrolls, and needs to by keyboard too.
        <section className="table-scroll" aria-label="Comparison table" tabIndex={0}>
          <table className={analysis.documents.length > 5 ? 'ledger many' : 'ledger'}>
            <thead>
              <tr>
                <th scope="col">Field</th>
                {analysis.documents.map((document) => (
                  <th scope="col" key={document.id}>
                    <span className="column-head">
                      <Tag letter={document.tag} />
                      <span className="clamp" title={document.name}>
                        {document.name}
                      </span>
                    </span>
                  </th>
                ))}
                {judged && <th scope="col">Result</th>}
              </tr>
            </thead>
            <tbody>
              {[...byCategory].map(([category, members]) => (
                <Fragment key={category}>
                  {byCategory.size > 1 && (
                    <tr className="category">
                      <th scope="colgroup" colSpan={columns}>
                        {CATEGORIES[category]}
                      </th>
                    </tr>
                  )}
                  {members.map((row) => (
                    <Row
                      key={row.key}
                      row={row}
                      judged={judged}
                      analysis={analysis}
                      onOpen={onOpen}
                    />
                  ))}
                </Fragment>
              ))}
            </tbody>
          </table>
        </section>
      )}
    </section>
  );
}

/** What the cited words alone do not say, and the reader should know was worked out. */
function remarks(facts: Fact[]): string[] {
  const all = facts.flatMap((fact) => {
    const currency = fact.normalized.split(' ')[0] ?? '?';
    const stated = /[A-Z]{3}|[€£$₹]/.test(fact.value);
    return [
      ...(fact.valueType === 'money' && !stated && currency !== '?'
        ? [`${currency}, from elsewhere in the document`]
        : []),
      ...(fact.labelStated ? [] : ['The document does not label this']),
    ];
  });
  return [...new Set(all)];
}

function Row({
  row,
  judged,
  analysis,
  onOpen,
}: {
  row: TableRow;
  judged: boolean;
  analysis: Analysis;
  onOpen: OpenSource;
}) {
  const letterOf = (id: string) =>
    analysis.documents.find((document) => document.id === id)?.tag ?? '?';
  const failed = new Set(
    analysis.documents.filter((document) => document.failed).map((document) => document.id),
  );
  const verdict = (
    <>
      <span className="verdict-name">{outcome(analysis, row)}</span>
      {row.notes.map((note) => (
        <span key={note} className="quiet">
          {note}
        </span>
      ))}
    </>
  );
  return (
    <tr data-verdict={row.verdict}>
      <th scope="row">
        {row.label}
        {row.period && <span className="quiet"> {row.period}</span>}
        {judged && <span className="verdict inline">{verdict}</span>}
      </th>
      {row.cells.map((cell) => {
        const gap = analysis.missing.find(
          (item) => item.documentId === cell.documentId && item.field === row.field,
        );
        return (
          <td key={cell.documentId}>
            {cell.facts.map((fact) => (
              <Quoted
                key={fact.id}
                citation={fact.citation}
                letter={letterOf(cell.documentId)}
                onOpen={onOpen}
              >
                {fact.value}
              </Quoted>
            ))}
            {remarks(cell.facts).map((remark) => (
              <span key={remark} className="quiet assumed">
                {remark}
              </span>
            ))}
            {cell.facts.length === 0 && (
              <span className="absent">
                {failed.has(cell.documentId)
                  ? 'Not analysed'
                  : gap?.reason === 'left_blank'
                    ? 'Left blank'
                    : 'Not stated'}
              </span>
            )}
          </td>
        );
      })}
      {judged && <td className="verdict">{verdict}</td>}
    </tr>
  );
}
