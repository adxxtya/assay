import type { Analysis } from '@assay/shared';
import { toTable } from './table.ts';
import { KINDS, SEVERITIES, VERDICTS } from './words.ts';

const tagsOf = (analysis: Analysis) =>
  new Map(analysis.documents.map((document) => [document.id, document.tag]));

/** The whole report. Every line that came from a document says which and where. */
export function toMarkdown(analysis: Analysis): string {
  const tags = tagsOf(analysis);
  const facts = new Map(analysis.facts.map((fact) => [fact.id, fact]));
  const cite = (ids: string[]) =>
    ids
      .flatMap((id) => facts.get(id) ?? [])
      .map(({ citation }) => `${tags.get(citation.documentId)}, ${citation.locator}`)
      .filter((text, index, all) => all.indexOf(text) === index)
      .join('; ');
  const section = (title: string, lines: string[]) =>
    lines.length > 0 ? [`## ${title}`, '', ...lines, ''] : [];
  const cell = (text: string) => text.replace(/\|/g, '\\|').replace(/\n/g, ' ');
  const obligations = analysis.facts.filter((fact) => fact.category === 'obligation');

  return [
    `# ${analysis.instruction}`,
    '',
    ...analysis.documents.map(
      (document) => `- ${document.tag}: ${document.name} (${KINDS[document.kind]})`,
    ),
    '',
    ...section(
      `Interpretation (${analysis.provider === 'mock' ? 'written by offline rules standing in for an AI model' : `written by AI, ${analysis.model}`})`,
      [
        ...analysis.summary.map((line) => `${line.text} [${cite(line.factIds)}]`),
        ...analysis.findings.map(
          (finding) =>
            `- **${finding.title}** (${SEVERITIES[finding.severity].toLowerCase()}). ${finding.explanation} [${cite(finding.factIds)}]`,
        ),
      ],
    ),
    ...section('Comparison (extracted and checked by code)', [
      `| Field | ${analysis.documents.map((document) => document.tag).join(' | ')} | Result |`,
      `| --- | ${analysis.documents.map(() => '---').join(' | ')} | --- |`,
      ...toTable(analysis).map(
        (row) =>
          `| ${cell(row.label)}${row.period ? ` ${row.period}` : ''} | ${row.cells
            .map(({ facts: stated }) =>
              stated.map((fact) => `${cell(fact.value)} (${fact.citation.locator})`).join('; '),
            )
            .join(' | ')} | ${[VERDICTS[row.verdict], ...row.notes].map(cell).join('. ')} |`,
      ),
    ]),
    ...section(
      'Missing information',
      analysis.missing.map(
        (item) => `- ${tags.get(item.documentId)}: ${item.label}. ${item.detail}`,
      ),
    ),
    ...section(
      'Obligations',
      obligations.map((fact) => `- ${fact.value} [${cite([fact.id])}]`),
    ),
    ...section(
      'Assumptions',
      analysis.assumptions.map((assumption) => `- ${assumption}`),
    ),
  ]
    .join('\n')
    .trimEnd();
}

/** The comparison as CSV, one column for each value and one for where it is. */
export function toCsv(analysis: Analysis): string {
  const header = [
    'Field',
    'Period',
    ...analysis.documents.flatMap((document) => [
      `${document.tag}: ${document.name}`,
      `${document.tag} source`,
    ]),
    'Result',
    'Note',
  ];
  const rows = toTable(analysis).map((row) => [
    row.label,
    row.period ?? '',
    ...row.cells.flatMap(({ facts }) => [
      facts.map((fact) => fact.value).join('; '),
      facts.map((fact) => fact.citation.locator).join('; '),
    ]),
    VERDICTS[row.verdict],
    row.notes.join(' '),
  ]);
  return [header, ...rows].map((row) => row.map(csvCell).join(',')).join('\r\n');
}

/**
 * Cell text comes from uploaded files. A spreadsheet would run "=HYPERLINK(...)"
 * as a formula, so anything that starts like one is marked as text.
 */
function csvCell(text: string): string {
  const risky = /^[=+\-@\t\r]/.test(text) && !/^-?[\d.,]+%?$/.test(text);
  const safe = risky ? `'${text}` : text;
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}
