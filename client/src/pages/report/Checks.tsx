import { type Analysis, CHECK_IDS } from '@assay/shared';
import { CheckIcon, XIcon } from '@phosphor-icons/react';
import { Quoted } from '../../components/Quoted.tsx';
import { Tag } from '../../components/Tag.tsx';
import { CHECKS, count, dateTime } from '../../lib/words.ts';
import type { PartProps } from '../ReportPage.tsx';

/** What was claimed, what was refused and why, and how the documents were read. */
export function Checks({ analysis, onOpen }: PartProps) {
  const { facts, rejected } = analysis;
  return (
    <>
      <section aria-labelledby="refused-title">
        <h2 id="refused-title">
          {rejected.length === 0
            ? 'Every claim passed its checks'
            : `${count(rejected.length, 'claim')} rejected`}
        </h2>
        <p>
          {rejected.length === 0
            ? `${count(facts.length, 'claim')} went through all seven checks: ${Object.values(CHECKS).join(', ').toLowerCase()}.`
            : 'The document does not support these, so they are used nowhere in this report.'}
        </p>
        {rejected.length > 0 && <Refused analysis={analysis} />}
      </section>
      {facts.length > 0 && (
        <details className="verified">
          <summary>
            <h2>{count(facts.length, 'verified value')}</h2>
          </summary>
          {/* biome-ignore lint/a11y/noNoninteractiveTabindex: a wide table scrolls, and needs to by keyboard too. */}
          <section className="table-scroll" aria-label="Verified values" tabIndex={0}>
            <table className="ledger">
              <thead>
                <tr>
                  <th scope="col">Field</th>
                  <th scope="col">Value</th>
                  <th scope="col">Document</th>
                  <th scope="col">Place</th>
                </tr>
              </thead>
              <tbody>
                {facts.map((fact) => {
                  const tag =
                    analysis.documents.find(({ id }) => id === fact.citation.documentId)?.tag ??
                    '?';
                  return (
                    <tr key={fact.id}>
                      <th scope="row">
                        {fact.label} {fact.period}
                      </th>
                      <td>
                        <Quoted citation={fact.citation} letter={tag} onOpen={onOpen}>
                          {fact.value}
                        </Quoted>
                      </td>
                      <td>
                        <Tag letter={tag} />
                      </td>
                      <td>{fact.citation.locator}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </section>
        </details>
      )}
      <Reading analysis={analysis} />
    </>
  );
}

function Refused({ analysis }: { analysis: Analysis }) {
  return (
    // biome-ignore lint/a11y/noNoninteractiveTabindex: a wide table scrolls, and needs to by keyboard too.
    <section className="table-scroll" aria-label="Rejected claims" tabIndex={0}>
      <table className="ledger refused">
        <thead>
          <tr>
            <th scope="col">What was claimed</th>
            {CHECK_IDS.map((id) => (
              <th scope="col" key={id} className="check-head">
                {CHECKS[id]}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {analysis.rejected.map((claim) => {
            const document = analysis.documents.find(({ id }) => id === claim.documentId);
            return (
              <tr key={claim.id}>
                <th scope="row">
                  <span className="claim">
                    <Tag letter={document?.tag ?? '?'} title={document?.name} />
                    <span>
                      {claim.field}: <del>{claim.value}</del>
                    </span>
                  </span>
                  {claim.checks
                    .filter((check) => !check.passed)
                    .map((check) => (
                      <span key={check.id} className="red-note">
                        {check.detail}
                      </span>
                    ))}
                </th>
                {CHECK_IDS.map((id) => {
                  const passed = claim.checks.find((check) => check.id === id)?.passed;
                  return (
                    <td key={id} data-passed={passed}>
                      {passed ? (
                        <CheckIcon size={18} aria-label="Passed" />
                      ) : (
                        <XIcon size={18} weight="bold" aria-label="Failed" />
                      )}
                    </td>
                  );
                })}
              </tr>
            );
          })}
        </tbody>
      </table>
    </section>
  );
}

function Reading({ analysis }: { analysis: Analysis }) {
  const { usage, provider, model, durationMs, assumptions } = analysis;
  const number = (amount: number) => amount.toLocaleString('en-GB');
  return (
    <section aria-labelledby="reading-title">
      <h2 id="reading-title">How this was read</h2>
      <dl className="method-facts">
        <div>
          <dt>Scope</dt>
          <dd>{analysis.plan.reading}</dd>
        </div>
        <div>
          <dt>Assumed</dt>
          {assumptions.length === 0 && <dd>Nothing.</dd>}
          {assumptions.map((assumption) => (
            <dd key={assumption}>{assumption}</dd>
          ))}
        </div>
        <div>
          <dt>Read by</dt>
          <dd>
            {provider === 'mock' ? `Offline rules (${model}), no AI service was called` : model}.{' '}
            {count(usage.calls, 'call')}, {provider === 'mock' ? 'about ' : ''}
            {number(usage.inputTokens)} tokens in and {number(usage.outputTokens)} out,{' '}
            {(durationMs / 1000).toFixed(2)} seconds.
          </dd>
        </div>
        <div>
          <dt>Run</dt>
          <dd>{dateTime(analysis.createdAt)}</dd>
        </div>
      </dl>
    </section>
  );
}
