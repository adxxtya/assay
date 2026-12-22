import type { Analysis } from '@assay/shared';
import { CHECKS, count, dateTime } from '../lib/words.ts';
import { type OpenSource, Quoted } from './Quoted.tsx';
import { Tag } from './Tag.tsx';

interface SectionProps {
  analysis: Analysis;
  onOpen: OpenSource;
}

const documentOf = (analysis: Analysis, id: string) =>
  analysis.documents.find((document) => document.id === id);

export function Missing({ analysis, onOpen }: SectionProps) {
  if (analysis.missing.length === 0) return null;
  return (
    <section className="block" aria-labelledby="missing-title">
      <h3 id="missing-title">Missing information</h3>
      <ul className="rows">
        {analysis.missing.map((item) => {
          const document = documentOf(analysis, item.documentId);
          return (
            <li key={`${item.documentId}${item.field}`}>
              <Tag letter={document?.tag ?? '?'} title={document?.name} />
              {item.citation ? (
                <Quoted citation={item.citation} letter={document?.tag ?? '?'} onOpen={onOpen}>
                  {item.label}
                </Quoted>
              ) : (
                <strong>{item.label}</strong>
              )}
              <span className="quiet">{item.detail}</span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

export function Obligations({ analysis, onOpen }: SectionProps) {
  const obligations = analysis.facts.filter((fact) => fact.category === 'obligation');
  if (obligations.length === 0) return null;
  return (
    <section className="block" aria-labelledby="obligations-title">
      <h3 id="obligations-title">Obligations</h3>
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

/** Opens by itself when something was refused, because that is worth seeing. */
export function Checks({ analysis }: { analysis: Analysis }) {
  const { facts, rejected } = analysis;
  return (
    <details className="block" open={rejected.length > 0}>
      <summary>
        <h3>
          {rejected.length === 0
            ? 'Every claim passed its checks'
            : `${count(rejected.length, 'claim')} rejected`}
        </h3>
        <span className="quiet">
          {rejected.length === 0
            ? `${count(facts.length, 'fact')} found word for word in their sources`
            : 'The document does not support these, so they are not used anywhere above'}
        </span>
      </summary>
      {rejected.length === 0 ? (
        <ul className="check-list">
          {Object.entries(CHECKS).map(([id, name]) => (
            <li key={id}>{name}</li>
          ))}
        </ul>
      ) : (
        <ul className="rejected">
          {rejected.map((claim) => (
            <li key={claim.id}>
              <Tag letter={documentOf(analysis, claim.documentId)?.tag ?? '?'} />
              <div>
                <p>
                  {claim.field}: <del>{claim.value}</del>
                </p>
                <p className="quiet">Claimed quote: {claim.quote || 'none'}</p>
                {claim.checks
                  .filter((check) => !check.passed)
                  .map((check) => (
                    <p key={check.id} className="failed-check">
                      <strong>{CHECKS[check.id]}: no.</strong> {check.detail}
                    </p>
                  ))}
              </div>
            </li>
          ))}
        </ul>
      )}
    </details>
  );
}

export function Method({ analysis }: { analysis: Analysis }) {
  const { usage, provider, model, durationMs } = analysis;
  const estimated = provider === 'mock' ? 'about ' : '';
  return (
    <details className="block">
      <summary>
        <h3>How this was read</h3>
        <span className="quiet">
          {analysis.assumptions.length === 0
            ? 'No assumptions made'
            : count(analysis.assumptions.length, 'assumption')}
        </span>
      </summary>
      <dl className="method">
        <dt>Scope</dt>
        <dd>{analysis.plan.reading}</dd>
        {analysis.assumptions.length > 0 && (
          <>
            <dt>Assumed</dt>
            {analysis.assumptions.map((assumption) => (
              <dd key={assumption}>{assumption}</dd>
            ))}
          </>
        )}
        <dt>Read by</dt>
        <dd>
          {provider === 'mock' ? `Offline rules (${model}), no AI service was called` : model}.{' '}
          {count(usage.calls, 'call')}, {estimated}
          {usage.inputTokens.toLocaleString('en-GB')} tokens in and{' '}
          {usage.outputTokens.toLocaleString('en-GB')} out, {(durationMs / 1000).toFixed(2)}{' '}
          seconds.
        </dd>
        <dt>Run</dt>
        <dd>{dateTime(analysis.createdAt)}</dd>
      </dl>
    </details>
  );
}
