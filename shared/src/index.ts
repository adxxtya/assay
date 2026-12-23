import { z } from 'zod';

/** The wire contract. Both ends import this file; neither redefines any of it. */

export const LIMITS = {
  maxFileBytes: 10 * 1024 * 1024,
  maxFilesPerUpload: 10,
  maxDocumentsPerAnalysis: 12,
  maxInstructionLength: 600,
} as const;

export const ACCEPTED_EXTENSIONS = ['pdf', 'txt', 'md', 'csv', 'png', 'jpg', 'jpeg'] as const;

export type DocumentFormat = 'pdf' | 'text' | 'csv' | 'image';

export type DocumentKind =
  | 'application_form'
  | 'licence'
  | 'financial_statement'
  | 'bank_letter'
  | 'agreement'
  | 'amendment'
  | 'other';

export interface Notice {
  code: string;
  message: string;
  /** The line the notice is about, when there is one. */
  segment: number | null;
}

/** The smallest addressable piece of a document: a line, or a CSV row. */
export interface Segment {
  ordinal: number;
  page: number | null;
  line: number;
  text: string;
}

export interface DocumentSummary {
  id: string;
  /** A short letter that identifies this document everywhere it is cited. */
  tag: string;
  name: string;
  format: DocumentFormat;
  kind: DocumentKind;
  sizeBytes: number;
  sha256: string;
  pageCount: number | null;
  segmentCount: number;
  ocrConfidence: number | null;
  notices: Notice[];
  createdAt: string;
}

export interface DocumentDetail extends DocumentSummary {
  segments: Segment[];
}

export interface UploadRejection {
  name: string;
  code: string;
  message: string;
}

export interface UploadResponse {
  accepted: DocumentSummary[];
  /** Files whose exact content was already in the library. */
  duplicates: DocumentSummary[];
  rejected: UploadRejection[];
}

export interface SampleSet {
  id: string;
  title: string;
  description: string;
  files: string[];
  instruction: string;
}

export type Category =
  'identity' | 'licence' | 'financial' | 'date' | 'obligation' | 'contact' | 'other';

export type ValueType =
  'name' | 'address' | 'identifier' | 'money' | 'number' | 'percent' | 'date' | 'text';

export interface Citation {
  documentId: string;
  segmentStart: number;
  segmentEnd: number;
  /** Text copied from the document by code, never retyped by a model. */
  quote: string;
  /** Exact character ranges to highlight, one per segment touched. */
  spans: { ordinal: number; start: number; end: number }[];
  locator: string;
}

/** A value that passed every grounding check. Never an opinion. */
export interface Fact {
  id: string;
  field: string;
  label: string;
  category: Category;
  valueType: ValueType;
  value: string;
  /** Canonical form used for comparison, e.g. an ISO date or a plain number. */
  normalized: string;
  period: string | null;
  entity: string | null;
  /** False when the document never names the field and the model inferred it. */
  labelStated: boolean;
  citation: Citation;
}

export const CHECK_IDS = [
  'source_exists',
  'quote_verbatim',
  'value_in_quote',
  'label_in_quote',
  'period_in_source',
  'entity_in_source',
  'type_valid',
] as const;
export type CheckId = (typeof CHECK_IDS)[number];

export interface CheckResult {
  id: CheckId;
  passed: boolean;
  detail: string;
}

/** Something the model claimed that the document does not support. */
export interface RejectedClaim {
  id: string;
  documentId: string;
  field: string;
  value: string;
  quote: string;
  segment: number;
  checks: CheckResult[];
}

export interface Subject {
  id: string;
  name: string;
  documentIds: string[];
}

export type Verdict = 'match' | 'equivalent' | 'conflict' | 'single';

export interface ComparisonRow {
  key: string;
  subjectId: string;
  field: string;
  label: string;
  category: Category;
  valueType: ValueType;
  period: string | null;
  verdict: Verdict;
  note: string | null;
  cells: { documentId: string; factIds: string[] }[];
}

export interface MissingItem {
  documentId: string;
  field: string;
  label: string;
  reason: 'left_blank' | 'not_stated';
  detail: string;
  citation: Citation | null;
}

export type Severity = 'high' | 'medium' | 'low' | 'info';

/** Interpretation. Always generated, always tied to facts that were not. */
export interface Finding {
  id: string;
  kind: 'discrepancy' | 'observation' | 'obligation';
  severity: Severity;
  title: string;
  explanation: string;
  factIds: string[];
  /** Figures in the prose that appear in no cited fact, so were worked out. */
  derivedFigures: string[];
}

export interface SummaryLine {
  text: string;
  factIds: string[];
  derivedFigures: string[];
}

export type ViewId = 'discrepancies' | 'comparison' | 'missing' | 'key_values' | 'obligations';

export interface AnalysisPlan {
  views: ViewId[];
  /** Empty means no restriction. */
  categories: Category[];
  fields: string[];
  reading: string;
  declined: { reason: string; suggestions: string[] } | null;
}

export type StageId = 'plan' | 'extract' | 'verify' | 'compare' | 'interpret';

export interface StageEvent {
  stage: StageId;
  status: 'running' | 'done' | 'failed';
  documentId: string | null;
  detail: string;
  elapsedMs: number;
}

export interface AnalysisDocument {
  id: string;
  tag: string;
  name: string;
  kind: DocumentKind;
  format: DocumentFormat;
  /** Could not be analysed in full, so a value it does not show may still be in it. */
  failed: boolean;
}

export interface Analysis {
  id: string;
  instruction: string;
  status: 'completed' | 'declined';
  provider: string;
  model: string;
  stressTest: boolean;
  createdAt: string;
  durationMs: number;
  usage: { inputTokens: number; outputTokens: number; calls: number };
  documents: AnalysisDocument[];
  plan: AnalysisPlan;
  /** Extracted: copied from documents and checked by code. */
  facts: Fact[];
  rejected: RejectedClaim[];
  /** Computed: derived from facts by code, with no model involved. */
  subjects: Subject[];
  comparison: ComparisonRow[];
  missing: MissingItem[];
  assumptions: string[];
  /** Interpreted: written by the model from the facts above. */
  summary: SummaryLine[];
  findings: Finding[];
  droppedFindings: number;
  notices: Notice[];
}

export interface AnalysisListItem {
  id: string;
  instruction: string;
  status: Analysis['status'];
  createdAt: string;
  documents: { id: string; tag: string; name: string }[];
  /** Null for a run saved before this was counted. */
  conflicts: number | null;
  stressTest: boolean;
}

export const analysisRequestSchema = z.strictObject({
  instruction: z
    .string()
    .trim()
    .min(3, 'Say what you want to know about these documents.')
    .max(
      LIMITS.maxInstructionLength,
      `Keep the instruction under ${LIMITS.maxInstructionLength} characters.`,
    ),
  documentIds: z
    .array(z.uuid())
    .min(1, 'Select at least one document.')
    .max(
      LIMITS.maxDocumentsPerAnalysis,
      `Select at most ${LIMITS.maxDocumentsPerAnalysis} documents.`,
    )
    .refine((ids) => new Set(ids).size === ids.length, 'Each document can be selected once.'),
  stressTest: z.boolean().default(false),
});
export type AnalysisRequest = z.input<typeof analysisRequestSchema>;

export interface ApiError {
  code: string;
  message: string;
  requestId: string;
}

/** One JSON object per line on the wire. */
export type AnalysisStreamEvent =
  | { type: 'stage'; event: StageEvent }
  | { type: 'result'; analysis: Analysis }
  | { type: 'error'; error: ApiError };

export interface Health {
  status: 'ok';
  provider: string;
  model: string;
}
