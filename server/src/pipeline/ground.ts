import type { ComparisonRow, Fact, Finding, SummaryLine } from '@assay/shared';
import type { InterpretationReply } from '../llm/schemas.ts';

export interface Grounded {
  summary: SummaryLine[];
  findings: Finding[];
  dropped: number;
}

/**
 * Holds the interpretation to the facts. A statement citing nothing, or citing
 * a fact that does not exist, is dropped. So is a "discrepancy" the comparison
 * did not find: the model may explain a conflict but cannot declare one.
 */
export function ground(
  reply: InterpretationReply,
  facts: Fact[],
  comparison: ComparisonRow[],
): Grounded {
  const byId = new Map(facts.map((fact) => [fact.id, fact]));
  const inConflict = new Set(
    comparison
      .filter((row) => row.verdict === 'conflict')
      .flatMap((row) => row.cells.flatMap((cell) => cell.factIds)),
  );
  const supported = (ids: string[]) => ids.length > 0 && ids.every((id) => byId.has(id));
  const figuresFor = (text: string, ids: string[]) =>
    derivedFigures(
      text,
      ids.flatMap((id) => byId.get(id) ?? []),
    );

  const summary = reply.summary
    .filter((line) => supported(line.factIds))
    .map((line) => {
      const factIds = [...new Set(line.factIds)];
      return { text: line.text, factIds, derivedFigures: figuresFor(line.text, factIds) };
    });
  const findings = reply.findings
    .filter(
      (finding) =>
        supported(finding.factIds) &&
        (finding.kind !== 'discrepancy' || finding.factIds.some((id) => inConflict.has(id))),
    )
    .map((finding, index) => {
      const factIds = [...new Set(finding.factIds)];
      return {
        ...finding,
        id: `finding-${index + 1}`,
        factIds,
        derivedFigures: figuresFor(`${finding.title} ${finding.explanation}`, factIds),
      };
    });
  const offered = reply.summary.length + reply.findings.length;
  return { summary, findings, dropped: offered - summary.length - findings.length };
}

const NUMBER = /\d+(?:[,.]\d+)*%?/g;
const canonical = (text: string) => text.replace(/,/g, '').replace(/%$/, '');

/** Numbers in the prose that are in none of the cited facts, so were worked out. */
export function derivedFigures(text: string, cited: Fact[]): string[] {
  const known = new Set(
    cited
      .flatMap((fact) => [fact.value, fact.normalized, fact.period ?? '', fact.citation.quote])
      .flatMap((source) => source.match(NUMBER) ?? [])
      .map(canonical),
  );
  return [...new Set((text.match(NUMBER) ?? []).filter((number) => !known.has(canonical(number))))];
}
