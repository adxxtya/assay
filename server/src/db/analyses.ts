import type {
  Analysis,
  AnalysisListItem,
  AnalysisPlan,
  Category,
  CheckResult,
  Citation,
  Fact,
  Finding,
  Notice,
  RejectedClaim,
  Severity,
  SummaryLine,
  ValueType,
} from '@assay/shared';
import { compare } from '../facts/compare.ts';
import { findMissing } from '../facts/missing.ts';
import { inScope } from '../facts/scope.ts';
import type { Database } from './database.ts';
import { type DocumentStore, tagFor } from './documents.ts';

/** What is stored. Comparisons and gaps are absent because they are derived. */
export interface AnalysisRecord
  extends Omit<Analysis, 'documents' | 'subjects' | 'comparison' | 'missing' | 'assumptions'> {
  documents: { id: string; failed: boolean }[];
}

interface AnalysisRow {
  id: string;
  instruction: string;
  status: Analysis['status'];
  provider: string;
  model: string;
  stress_test: number;
  plan: string;
  notices: string;
  dropped_findings: number;
  input_tokens: number;
  output_tokens: number;
  provider_calls: number;
  duration_ms: number;
  created_at: string;
  conflicts: number | null;
}

interface FactRow {
  id: string;
  document_id: string;
  field: string;
  label: string;
  category: Category;
  value_type: ValueType;
  value: string;
  normalized: string;
  period: string | null;
  entity: string | null;
  label_stated: number;
  segment_start: number;
  segment_end: number;
  quote: string;
  spans: string;
  locator: string;
}

interface FindingRow {
  id: string;
  section: 'summary' | 'finding';
  kind: Finding['kind'];
  severity: Severity;
  title: string;
  explanation: string;
  derived_figures: string;
}

export class AnalysisStore {
  readonly #db: Database;
  readonly #documents: DocumentStore;

  constructor(db: Database, documents: DocumentStore) {
    this.#db = db;
    this.#documents = documents;
  }

  list(): AnalysisListItem[] {
    const rows = this.#db.all<AnalysisRow>(
      'SELECT * FROM analyses ORDER BY created_at DESC, rowid DESC LIMIT 100',
    );
    return rows.map((row) => ({
      id: row.id,
      instruction: row.instruction,
      status: row.status,
      createdAt: row.created_at,
      conflicts: row.conflicts,
      stressTest: row.stress_test === 1,
      documents: this.#db
        .all<{ id: string; position: number; name: string }>(
          'SELECT d.id, d.position, d.name FROM analysis_documents a JOIN documents d ON d.id = a.document_id WHERE a.analysis_id = ? ORDER BY d.position',
          row.id,
        )
        .map(({ id, position, name }) => ({ id, tag: tagFor(position), name })),
    }));
  }

  countConflicts({ id, comparison }: Analysis): void {
    const conflicts = comparison.filter((row) => row.verdict === 'conflict').length;
    this.#db.run('UPDATE analyses SET conflicts = ? WHERE id = ?', conflicts, id);
  }

  save(record: AnalysisRecord): void {
    const analysis_id = record.id;
    const summary = record.summary.map((line, index) => ({
      ...line,
      id: `summary-${index + 1}`,
      section: 'summary',
      kind: 'observation',
      severity: 'info',
      title: '',
      explanation: line.text,
    }));
    const findings = [
      ...summary,
      ...record.findings.map((finding) => ({ ...finding, section: 'finding' })),
    ];

    this.#db.transaction(() => {
      this.#db.insert('analyses', [
        {
          id: record.id,
          instruction: record.instruction,
          status: record.status,
          provider: record.provider,
          model: record.model,
          stress_test: Number(record.stressTest),
          plan: JSON.stringify(record.plan),
          notices: JSON.stringify(record.notices),
          dropped_findings: record.droppedFindings,
          input_tokens: record.usage.inputTokens,
          output_tokens: record.usage.outputTokens,
          provider_calls: record.usage.calls,
          duration_ms: record.durationMs,
          created_at: record.createdAt,
        },
      ]);
      this.#db.insert(
        'analysis_documents',
        record.documents.map(({ id, failed }) => ({
          analysis_id,
          document_id: id,
          failed: Number(failed),
        })),
      );
      this.#db.insert(
        'facts',
        record.facts.map((fact, position) => factRow(analysis_id, fact, position)),
      );
      this.#db.insert(
        'rejected_claims',
        record.rejected.map((claim) => ({
          analysis_id,
          id: claim.id,
          document_id: claim.documentId,
          field: claim.field,
          value: claim.value,
          quote: claim.quote,
          segment: claim.segment,
          checks: JSON.stringify(claim.checks),
        })),
      );
      this.#db.insert(
        'findings',
        findings.map((finding, position) => ({
          analysis_id,
          id: finding.id,
          position,
          section: finding.section,
          kind: finding.kind,
          severity: finding.severity,
          title: finding.title,
          explanation: finding.explanation,
          derived_figures: JSON.stringify(finding.derivedFigures),
        })),
      );
      this.#db.insert(
        'finding_facts',
        findings.flatMap((finding) =>
          finding.factIds.map((fact_id, position) => ({
            analysis_id,
            finding_id: finding.id,
            fact_id,
            position,
          })),
        ),
      );
    });
  }

  find(id: string): Analysis | null {
    const row = this.#db.get<AnalysisRow>('SELECT * FROM analyses WHERE id = ?', id);
    if (!row) return null;
    const plan = JSON.parse(row.plan) as AnalysisPlan;
    const links = this.#db.all<{ document_id: string; failed: number }>(
      'SELECT a.document_id, a.failed FROM analysis_documents a JOIN documents d ON d.id = a.document_id WHERE a.analysis_id = ? ORDER BY d.position',
      id,
    );
    const documents = links.flatMap((link) => this.#documents.find(link.document_id) ?? []);
    const facts = this.#facts(id);
    const { subjects, rows, assumptions } = compare(documents, facts);
    // Nothing can be called missing from a document that was never read.
    const failed = new Set(links.flatMap((link) => (link.failed ? [link.document_id] : [])));
    const readable = documents.filter((document) => !failed.has(document.id));
    const missing =
      row.status === 'declined'
        ? []
        : findMissing(readable, facts).filter(
            (item) =>
              // A blank is worth showing whenever gaps were asked about, whatever the field.
              (item.reason === 'left_blank' && plan.views.includes('missing')) ||
              inScope(plan, item.field),
          );
    return {
      id: row.id,
      instruction: row.instruction,
      status: row.status,
      provider: row.provider,
      model: row.model,
      stressTest: row.stress_test === 1,
      createdAt: row.created_at,
      durationMs: row.duration_ms,
      usage: {
        inputTokens: row.input_tokens,
        outputTokens: row.output_tokens,
        calls: row.provider_calls,
      },
      documents: documents.map(({ id, tag, name, kind, format }) => ({
        id,
        tag,
        name,
        kind,
        format,
        failed: failed.has(id),
      })),
      plan,
      facts,
      rejected: this.#rejected(id),
      subjects: row.status === 'declined' ? [] : subjects,
      comparison: rows,
      missing,
      assumptions: row.status === 'declined' ? [] : assumptions,
      ...this.#findings(id),
      droppedFindings: row.dropped_findings,
      notices: JSON.parse(row.notices) as Notice[],
    };
  }

  #facts(analysisId: string): Fact[] {
    return this.#db
      .all<FactRow>('SELECT * FROM facts WHERE analysis_id = ? ORDER BY position', analysisId)
      .map((row) => ({
        id: row.id,
        field: row.field,
        label: row.label,
        category: row.category,
        valueType: row.value_type,
        value: row.value,
        normalized: row.normalized,
        period: row.period,
        entity: row.entity,
        labelStated: row.label_stated === 1,
        citation: {
          documentId: row.document_id,
          segmentStart: row.segment_start,
          segmentEnd: row.segment_end,
          quote: row.quote,
          spans: JSON.parse(row.spans) as Citation['spans'],
          locator: row.locator,
        },
      }));
  }

  #rejected(analysisId: string): RejectedClaim[] {
    return this.#db
      .all<{
        id: string;
        document_id: string;
        field: string;
        value: string;
        quote: string;
        segment: number;
        checks: string;
      }>('SELECT * FROM rejected_claims WHERE analysis_id = ? ORDER BY rowid', analysisId)
      .map((row) => ({
        id: row.id,
        documentId: row.document_id,
        field: row.field,
        value: row.value,
        quote: row.quote,
        segment: row.segment,
        checks: JSON.parse(row.checks) as CheckResult[],
      }));
  }

  #findings(analysisId: string): { summary: SummaryLine[]; findings: Finding[] } {
    const links = this.#db.all<{ finding_id: string; fact_id: string }>(
      'SELECT finding_id, fact_id FROM finding_facts WHERE analysis_id = ? ORDER BY position',
      analysisId,
    );
    const rows = this.#db
      .all<FindingRow>('SELECT * FROM findings WHERE analysis_id = ? ORDER BY position', analysisId)
      .map((row) => ({
        ...row,
        factIds: links.filter((link) => link.finding_id === row.id).map((link) => link.fact_id),
        derivedFigures: JSON.parse(row.derived_figures) as string[],
      }));
    return {
      summary: rows
        .filter((row) => row.section === 'summary')
        .map(({ explanation, factIds, derivedFigures }) => ({
          text: explanation,
          factIds,
          derivedFigures,
        })),
      findings: rows
        .filter((row) => row.section === 'finding')
        .map(({ id, kind, severity, title, explanation, factIds, derivedFigures }) => ({
          id,
          kind,
          severity,
          title,
          explanation,
          factIds,
          derivedFigures,
        })),
    };
  }
}

function factRow(analysis_id: string, fact: Fact, position: number) {
  const { citation } = fact;
  return {
    analysis_id,
    id: fact.id,
    document_id: citation.documentId,
    position,
    field: fact.field,
    label: fact.label,
    category: fact.category,
    value_type: fact.valueType,
    value: fact.value,
    normalized: fact.normalized,
    period: fact.period,
    entity: fact.entity,
    label_stated: Number(fact.labelStated),
    segment_start: citation.segmentStart,
    segment_end: citation.segmentEnd,
    quote: citation.quote,
    spans: JSON.stringify(citation.spans),
    locator: citation.locator,
  };
}
