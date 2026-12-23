import { PageHead } from '../components/PageHead.tsx';
import { CHECKS, STAGES } from '../lib/words.ts';

const FLOW = [
  { stage: 'plan', by: 'ai', sees: 'Your instruction, and the name and type of each document' },
  { stage: 'extract', by: 'ai', sees: 'One document at a time, never two together' },
  { stage: 'verify', by: 'code', sees: 'Each claim, and the line it says it came from' },
  { stage: 'compare', by: 'code', sees: 'Only the values that passed' },
  { stage: 'interpret', by: 'ai', sees: 'The checked values, never the documents' },
] as const;

const REFUSED: [keyof typeof CHECKS, string][] = [
  ['source_exists', 'Cites line 99,999 of a 22-line form'],
  ['quote_verbatim', 'Quotes “H91 X2P0” where the form says “H91 X2P7”'],
  ['value_in_quote', 'Quotes “EUR 4.6 million” and claims EUR 4.6'],
  ['label_in_quote', 'Takes the net profit line and calls it revenue'],
  ['period_in_source', 'Gives a 2025 figure as 2024'],
  ['entity_in_source', 'Names a company the document never mentions'],
  ['type_valid', 'Gives 31 February as a date'],
];

/** Why a reader can trust a value here, for someone who has no reason to yet. */
export function MethodPage() {
  return (
    <>
      <PageHead name="How it checks">
        <p>
          A model reads the documents, but nothing it says is taken on trust. Code looks up every
          claim in the document it came from, and code decides what conflicts.
        </p>
      </PageHead>
      <ol className="flow">
        {FLOW.map(({ stage, by, sees }) => (
          <li key={stage} data-by={by}>
            <h2>{STAGES[stage]}</h2>
            <p>{sees}</p>
            <p className="flow-by">{by === 'ai' ? 'Done by the model' : 'Done by code'}</p>
          </li>
        ))}
      </ol>
      <div className="method-columns">
        <section aria-labelledby="seven-title">
          <h2 id="seven-title">Seven checks on every claim</h2>
          <p>A claim that fails any one of them is left out, and the report says which.</p>
          <table className="ledger">
            <thead>
              <tr>
                <th scope="col">The check</th>
                <th scope="col">What it would refuse</th>
              </tr>
            </thead>
            <tbody>
              {REFUSED.map(([id, example]) => (
                <tr key={id}>
                  <th scope="row">{CHECKS[id]}</th>
                  <td>{example}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
        <section aria-labelledby="colours-title">
          <h2 id="colours-title">What the colours mean</h2>
          <dl className="legend">
            <dt>
              <span className="quoted-text">14 Quay Street</span>
            </dt>
            <dd>Copied from a document. Click it to see where.</dd>
            <dt>
              <span className="ringed">14</span>
            </dt>
            <dd>The part that another document has differently.</dd>
            <dt>
              <span className="legend-machine">Check this first</span>
            </dt>
            <dd>Written by the model about the values, not taken from a document.</dd>
          </dl>
          <h2>Try to fool it</h2>
          <p>
            Turn on <strong>Stress test</strong> before an analysis. False claims are slipped into
            the model’s replies, and the report shows each one with the check that caught it.
          </p>
        </section>
      </div>
    </>
  );
}
