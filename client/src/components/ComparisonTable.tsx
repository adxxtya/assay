import type { Analysis } from '@assay/shared';
import { Fragment, useState } from 'react';
import { isShared, type TableRow, toTable } from '../lib/table.ts';
import { CATEGORIES, VERDICTS } from '../lib/words.ts';
import { type OpenSource, Quoted } from './Quoted.tsx';
import { Tag } from './Tag.tsx';

type Filter = 'conflicts' | 'shared' | 'all';

export function ComparisonTable({ analysis, onOpen }: { analysis: Analysis; onOpen: OpenSource }) {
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
    <section className="block" aria-labelledby="comparison-title">
      <div className="block-head">
        <h3 id="comparison-title">{single ? 'Key values' : 'Comparison'}</h3>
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
          <table>
            <thead>
              <tr>
                <th scope="col">Field</th>
                {analysis.documents.map((document) => (
                  <th scope="col" key={document.id}>
                    <span className="column-head">
                      <Tag letter={document.tag} />
                      <span>{document.name}</span>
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
  const apart = analysis.subjects.length > 1 && row.verdict === 'single' && isShared(row);
  const failed = new Set(
    analysis.documents.filter((document) => document.failed).map((document) => document.id),
  );
  return (
    <tr data-verdict={row.verdict}>
      <th scope="row">
        {row.label}
        {row.period && <span className="quiet"> {row.period}</span>}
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
      {judged && (
        <td className="verdict">
          <span className="verdict-name">
            {apart ? 'Different companies' : VERDICTS[row.verdict]}
          </span>
          {row.notes.map((note) => (
            <span key={note} className="quiet">
              {note}
            </span>
          ))}
        </td>
      )}
    </tr>
  );
}
