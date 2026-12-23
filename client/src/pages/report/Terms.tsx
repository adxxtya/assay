import type { Analysis } from '@assay/shared';
import { Quoted } from '../../components/Quoted.tsx';
import { Tag } from '../../components/Tag.tsx';
import { groupValues } from '../../lib/collate.ts';
import { conflictsOf } from '../../lib/marks.ts';
import type { PartProps } from '../ReportPage.tsx';

const documentOf = (analysis: Analysis, id: string) =>
  analysis.documents.find((document) => document.id === id);

/** Dates in order, what someone has to do, and what nobody filled in. */
export function Terms({ analysis, onOpen }: PartProps) {
  return (
    <div className="terms">
      <Dates analysis={analysis} onOpen={onOpen} />
      <div>
        <Obligations analysis={analysis} onOpen={onOpen} />
        {analysis.missing.length > 0 ? (
          <Missing analysis={analysis} onOpen={onOpen} />
        ) : (
          <section>
            <h2>Missing information</h2>
            <p className="quiet">No expected field was left out.</p>
          </section>
        )}
      </div>
    </div>
  );
}

function Dates({ analysis, onOpen }: PartProps) {
  const disputed = new Set(
    conflictsOf(analysis).flatMap((row) => row.cells.flatMap((cell) => cell.factIds)),
  );
  const dates = [
    ...Map.groupBy(
      analysis.facts.filter((fact) => fact.valueType === 'date'),
      (fact) => fact.field,
    ).values(),
  ]
    .flatMap(groupValues)
    .flatMap((group) => (group[0] ? [{ first: group[0], group }] : []))
    .sort((a, b) => a.first.normalized.localeCompare(b.first.normalized));
  // The day the analysis was run, so a saved report always reads the same.
  const today = analysis.createdAt.slice(0, 10);
  const next = dates.findIndex(({ first }) => first.normalized > today);
  const todayAt = next === -1 ? dates.length : next;
  return (
    <section aria-labelledby="dates-title">
      <h2 id="dates-title">Dates in order</h2>
      {dates.length === 0 ? (
        <p className="quiet">These documents state no dates that were asked for.</p>
      ) : (
        <ol className="dates">
          {dates.map(({ first, group }, index) => (
            <li
              key={first.id}
              data-past={index < todayAt || undefined}
              data-next={index === todayAt || undefined}
            >
              <Quoted
                citation={first.citation}
                letter={documentOf(analysis, first.citation.documentId)?.tag ?? '?'}
                onOpen={onOpen}
              >
                {first.value}
              </Quoted>
              <span>
                {first.label}{' '}
                {group.map((fact) => (
                  <Tag
                    key={fact.id}
                    letter={documentOf(analysis, fact.citation.documentId)?.tag ?? '?'}
                  />
                ))}
                {disputed.has(first.id) && <span className="disputed"> In dispute</span>}
              </span>
            </li>
          ))}
        </ol>
      )}
      {dates.length > 0 && (
        <p className="quiet">
          {todayAt === 0
            ? 'All of these were still to come when this was run.'
            : todayAt === dates.length
              ? 'All of these had passed when this was run.'
              : 'Dates above the line had passed when this was run.'}
        </p>
      )}
    </section>
  );
}

export function Missing({ analysis, onOpen }: PartProps) {
  return (
    <section aria-labelledby="missing-title">
      <h2 id="missing-title">Missing information</h2>
      <ul className="rows">
        {analysis.missing.map((item) => {
          const document = documentOf(analysis, item.documentId);
          return (
            <li key={`${item.documentId}${item.field}`}>
              <Tag letter={document?.tag ?? '?'} title={document?.name} />
              <div>
                {item.citation ? (
                  <Quoted citation={item.citation} letter={document?.tag ?? '?'} onOpen={onOpen}>
                    {item.label}
                  </Quoted>
                ) : (
                  <strong>{item.label}</strong>
                )}
                <p className="quiet">{item.detail}</p>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function Obligations({ analysis, onOpen }: PartProps) {
  const obligations = analysis.facts.filter((fact) => fact.category === 'obligation');
  return (
    <section aria-labelledby="obligations-title">
      <h2 id="obligations-title">Obligations</h2>
      {obligations.length === 0 && <p className="quiet">None that this instruction asked about.</p>}
      <ul className="rows">
        {obligations.map((fact) => {
          const document = documentOf(analysis, fact.citation.documentId);
          return (
            <li key={fact.id}>
              <Tag letter={document?.tag ?? '?'} title={document?.name} />
              <Quoted citation={fact.citation} letter={document?.tag ?? '?'} onOpen={onOpen}>
                {fact.value}
              </Quoted>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
