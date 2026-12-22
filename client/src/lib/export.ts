import type { Analysis } from '@assay/shared';
import { outcome, toTable } from './table.ts';
import { KINDS, SEVERITIES } from './words.ts';

const tagsOf = (analysis: Analysis) =>
  new Map(analysis.documents.map((document) => [document.id, document.tag]));

/**
 * Text from a document or a model, made safe to paste into a page that renders
 * Markdown or HTML: no links, images, headings or tags that were not ours.
 */
const plain = (text: string) =>
  text
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[\\`*_[\]<>#|~]/g, '\\$&');

/** The whole report. Every line that came from a document says which and where. */
export function toMarkdown(analysis: Analysis): string {
  const tags = tagsOf(analysis);
  const facts = new Map(analysis.facts.map((fact) => [fact.id, fact]));
  const cite = (ids: string[]) => {
    const places = ids
      .flatMap((id) => facts.get(id) ?? [])
      .map(({ citation }) => `${tags.get(citation.documentId)}, ${citation.locator}`);
    return `(${[...new Set(places)].join('; ')})`;
  };
  const section = (title: string, lines: string[]) =>
    lines.length > 0 ? [`## ${title}`, '', ...lines, ''] : [];
  const row = (cells: string[]) => `| ${cells.join(' | ')} |`;
  const author =
    analysis.provider === 'mock'
      ? 'written by offline rules standing in for an AI model'
      : `written by AI, ${analysis.model}`;

  return [
    `# ${plain(analysis.instruction)}`,
    '',
    ...analysis.documents.map(
      (document) => `- ${document.tag}: ${plain(document.name)} (${KINDS[document.kind]})`,
    ),
    '',
    ...section('Comparison (extracted and checked by code)', [
      row(['Field', ...analysis.documents.map((document) => document.tag), 'Result']),
      row(['---', ...analysis.documents.map(() => '---'), '---']),
      ...toTable(analysis).map((line) =>
        row([
          plain(`${line.label} ${line.period ?? ''}`),
          ...line.cells.map(({ facts: stated }) =>
            stated.map((fact) => `${plain(fact.value)} (${fact.citation.locator})`).join('; '),
          ),
          plain([outcome(analysis, line), ...line.notes].join('. ')),
        ]),
      ),
    ]),
    ...section(`Interpretation (${author})`, [
      ...analysis.summary.map((line) => `- ${plain(line.text)} ${cite(line.factIds)}`),
      ...analysis.findings.map(
        (finding) =>
          `- **${plain(finding.title)}** (${SEVERITIES[finding.severity].toLowerCase()}). ${plain(finding.explanation)} ${cite(finding.factIds)}`,
      ),
    ]),
    ...section(
      'Missing information',
      analysis.missing.map(
        (item) => `- ${tags.get(item.documentId)}: ${plain(item.label)}. ${plain(item.detail)}`,
      ),
    ),
    ...section(
      'Obligations',
      analysis.facts
        .filter((fact) => fact.category === 'obligation')
        .map((fact) => `- ${plain(fact.value)} ${cite([fact.id])}`),
    ),
    ...section(
      'Assumptions',
      analysis.assumptions.map((assumption) => `- ${plain(assumption)}`),
    ),
    ...section(
      'Notices',
      analysis.notices.map((notice) => `- ${plain(notice.message)}`),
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
    outcome(analysis, row),
    row.notes.join(' '),
  ]);
  return [header, ...rows].map((row) => row.map(csvCell).join(',')).join('\r\n');
}

/**
 * Cell text comes from uploaded files. A spreadsheet would run "=HYPERLINK(...)"
 * as a formula, so anything that starts like one is marked as text. Every cell
 * is quoted, so a separator inside one cannot start another.
 */
function csvCell(text: string): string {
  const line = text.replace(/\s+/g, ' ').trim();
  const formula = /^[=+\-@]/.test(line) && !/^-?\d[\d.,]*%?$/.test(line);
  return `"${formula ? "'" : ''}${line.replace(/"/g, '""')}"`;
}
