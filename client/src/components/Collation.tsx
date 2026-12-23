import type { Analysis, Fact } from '@assay/shared';
import { collate, groupValues, toScale } from '../lib/collate.ts';
import { type OpenSource, Quoted } from './Quoted.tsx';
import { Tag } from './Tag.tsx';

/**
 * One field as each document has it, one above the other so the eye can run
 * down them. Documents that agree are kept together. No side is called right.
 */
export function Collation({
  facts,
  documents,
  onOpen,
}: {
  facts: Fact[];
  documents: Analysis['documents'];
  onOpen: OpenSource;
}) {
  const groups = groupValues(facts);
  const readings = groups.flatMap(([first]) => first?.normalized ?? []);
  const documentOf = (fact: Fact) =>
    documents.find((document) => document.id === fact.citation.documentId);
  return (
    <div className="collation">
      {groups.map((group) => (
        <ul key={group[0]?.normalized} className="slips">
          {group.map((fact) => {
            const document = documentOf(fact);
            return (
              <li key={fact.id} className="slip">
                <Tag letter={document?.tag ?? '?'} />
                <Quoted citation={fact.citation} letter={document?.tag ?? '?'} onOpen={onOpen}>
                  <Reading fact={fact} others={readings} />
                </Quoted>
                <span className="slip-source">
                  {document?.name}, {fact.citation.locator}
                </span>
              </li>
            );
          })}
        </ul>
      ))}
      <ScaleLine groups={groups} letterOf={(fact) => documentOf(fact)?.tag ?? '?'} />
    </div>
  );
}

function Reading({ fact, others }: { fact: Fact; others: string[] }) {
  return collate(fact, others).map((piece, index) => (
    // biome-ignore lint/suspicious/noArrayIndexKey: the parts of a fixed value never reorder.
    <span key={index} className={piece.gap ? 'gap' : undefined}>
      {piece.differs ? <span className="ringed">{piece.text}</span> : piece.text}
    </span>
  ));
}

/** Amounts and dates placed by size, so near and far look near and far. */
function ScaleLine({ groups, letterOf }: { groups: Fact[][]; letterOf: (fact: Fact) => string }) {
  const scale = toScale(groups);
  if (!scale) return null;
  return (
    <figure className="scale">
      <div className="scale-line" aria-hidden="true">
        {scale.points.map(({ facts, at }) => (
          <span key={at} className="scale-point" style={{ left: `${at * 100}%` }}>
            {facts.map((fact) => (
              <Tag key={fact.id} letter={letterOf(fact)} />
            ))}
          </span>
        ))}
      </div>
      <figcaption>{scale.span}</figcaption>
    </figure>
  );
}
