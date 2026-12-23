import { randomUUID } from 'node:crypto';
import type {
  Analysis,
  AnalysisPlan,
  DocumentDetail,
  Fact,
  Notice,
  RejectedClaim,
  StageEvent,
} from '@assay/shared';
import type { AnalysisStore } from '../db/analyses.ts';
import type { DocumentStore } from '../db/documents.ts';
import { AppError } from '../errors.ts';
import { customFieldId, fieldById, UNNAMED } from '../facts/catalogue.ts';
import { compare } from '../facts/compare.ts';
import { normalise, normalisePeriod, onlyCurrency } from '../facts/normalise.ts';
import { IDENTITY_KEYS, inScope } from '../facts/scope.ts';
import { type Claim, verify } from '../facts/verify.ts';
import { createLimiter } from '../limiter.ts';
import { type AnalysisProvider, ProviderError, parseReply, type Reply } from '../llm/provider.ts';
import {
  type ClaimsReply,
  claimsSchema,
  interpretationSchema,
  planSchema,
} from '../llm/schemas.ts';
import { makeUnfaithful } from '../llm/unfaithful.ts';
import { chunkSegments, MAX_CHUNKS } from './chunk.ts';
import { ground } from './ground.ts';

export interface AnalyseDependencies {
  provider: AnalysisProvider;
  documents: DocumentStore;
  analyses: AnalysisStore;
  chunkChars: number;
}

export interface AnalyseRequest {
  instruction: string;
  documentIds: string[];
  stressTest: boolean;
}

type Emit = (event: StageEvent) => void;

const PARALLEL_CALLS = 4;
/** Every fact is compared with every other for the same field, so the total has to have a ceiling. */
const MAX_FACTS = 500;

type DraftFact = Omit<Fact, 'id'>;
type DraftRejection = Omit<RejectedClaim, 'id'>;

interface Reading {
  document: DocumentDetail;
  facts: DraftFact[];
  rejected: DraftRejection[];
  notices: Notice[];
  failed: boolean;
}

/**
 * Plan, extract, verify, compare, interpret. Each document is read on its own.
 * Documents only meet once their facts have been checked, and they meet in code.
 */
export async function analyse(
  request: AnalyseRequest,
  dependencies: AnalyseDependencies,
  emit: Emit,
  signal: AbortSignal,
): Promise<Analysis> {
  const { analyses } = dependencies;
  const provider = request.stressTest
    ? makeUnfaithful(dependencies.provider)
    : dependencies.provider;
  const documents = loadDocuments(request.documentIds, dependencies.documents);
  // Names and kinds only. The planning and interpreting calls never see document text.
  const labels = documents.map(({ id, tag, name, kind }) => ({ id, tag, name, kind }));
  const { instruction } = request;
  const started = performance.now();
  const usage = { inputTokens: 0, outputTokens: 0, calls: 0 };
  const track = async (call: Promise<Reply>): Promise<Reply> => {
    const reply = await call;
    signal.throwIfAborted();
    usage.inputTokens += reply.inputTokens;
    usage.outputTokens += reply.outputTokens;
    usage.calls += 1;
    return reply;
  };
  const stage = createStages(emit, started);
  const record = {
    id: randomUUID(),
    instruction,
    provider: provider.name,
    model: provider.model,
    stressTest: request.stressTest,
    createdAt: new Date().toISOString(),
    usage,
  };
  const finish = (
    rest: Omit<Parameters<AnalysisStore['save']>[0], keyof typeof record | 'durationMs'>,
  ) => {
    // One may have been deleted while this ran.
    loadDocuments(request.documentIds, dependencies.documents);
    analyses.save({ ...record, ...rest, durationMs: Math.round(performance.now() - started) });
    // Read back, so the live result and a reopened one cannot differ.
    const saved = analyses.find(record.id);
    if (!saved) throw new Error('The analysis was not saved.');
    analyses.countConflicts(saved);
    return saved;
  };

  stage('plan', 'running', 'Reading the instruction');
  const plan: AnalysisPlan = parseReply(
    planSchema,
    await track(provider.plan({ instruction, documents: labels }, signal)),
  );
  stage('plan', 'done', plan.reading);
  if (plan.declined) {
    return finish({
      status: 'declined',
      plan,
      documents: documents.map(({ id }) => ({ id, failed: false })),
      facts: [],
      rejected: [],
      summary: [],
      findings: [],
      droppedFindings: 0,
      notices: [],
    });
  }

  const limit = createLimiter(PARALLEL_CALLS);
  const readings = await Promise.all(
    documents.map((document) => {
      stage('extract', 'running', `Reading ${document.name}`, document.id);
      return readDocument(document, instruction, dependencies.chunkChars, (input) =>
        limit(() => {
          signal.throwIfAborted();
          return track(provider.extract(input, signal));
        }),
      ).then((reading) => {
        stage(
          'extract',
          reading.failed ? 'failed' : 'done',
          reading.failed
            ? 'Could not be analysed'
            : `${reading.facts.length + reading.rejected.length} claims`,
          document.id,
        );
        return reading;
      });
    }),
  );
  signal.throwIfAborted();
  if (readings.every((reading) => reading.failed)) {
    throw new AppError(
      502,
      'analysis_failed',
      readings[0]?.notices[0]?.message ?? 'No document could be analysed.',
    );
  }

  const facts = readings
    .flatMap((reading) => reading.facts)
    .filter(
      (fact) =>
        IDENTITY_KEYS.includes(fact.field) ||
        inScope(plan, fact.field, { category: fact.category, type: fact.valueType }),
    )
    .map((fact, index) => ({ id: `f${index + 1}`, ...fact }));
  const rejected = readings
    .flatMap((reading) => reading.rejected)
    .map((claim, index) => ({ id: `r${index + 1}`, ...claim }));
  stage(
    'verify',
    'done',
    `${readings.reduce((total, reading) => total + reading.facts.length, 0)} verified, ${rejected.length} rejected`,
  );

  const { subjects, rows } = compare(documents, facts);
  const conflicts = rows.filter((row) => row.verdict === 'conflict').length;
  stage('compare', 'done', `${rows.length} fields, ${conflicts} in conflict`);

  const notices = readings.flatMap((reading) => reading.notices);
  const interpretation = await interpret();
  return finish({
    status: 'completed',
    plan,
    documents: readings.map((reading) => ({ id: reading.document.id, failed: reading.failed })),
    facts,
    rejected,
    summary: interpretation.summary,
    findings: interpretation.findings,
    droppedFindings: interpretation.dropped,
    notices,
  });

  /** Facts and comparisons stand without a model, so losing it here is not fatal. */
  async function interpret() {
    const nothing = { summary: [], findings: [], dropped: 0 };
    if (facts.length === 0) return nothing;
    stage('interpret', 'running', 'Explaining the results');
    try {
      const reply = parseReply(
        interpretationSchema,
        await track(
          provider.interpret(
            { instruction, plan, documents: labels, subjects, facts, comparison: rows },
            signal,
          ),
        ),
      );
      const grounded = ground(reply, facts, rows);
      stage(
        'interpret',
        'done',
        `${grounded.findings.length} findings, ${grounded.dropped} dropped`,
      );
      return grounded;
    } catch (error) {
      if (!(error instanceof ProviderError)) throw error;
      stage('interpret', 'failed', error.message);
      notices.push({
        code: error.code,
        message: `${error.message} The facts and comparisons below do not depend on it.`,
        segment: null,
      });
      return nothing;
    }
  }
}

function createStages(emit: Emit, started: number) {
  return (
    stage: StageEvent['stage'],
    status: StageEvent['status'],
    detail: string,
    documentId: string | null = null,
  ) =>
    emit({ stage, status, detail, documentId, elapsedMs: Math.round(performance.now() - started) });
}

function loadDocuments(ids: string[], store: DocumentStore): DocumentDetail[] {
  const documents = ids.flatMap((id) => store.find(id) ?? []);
  if (documents.length !== ids.length) {
    throw new AppError(
      404,
      'document_not_found',
      'One of the selected documents is no longer here. Refresh and try again.',
    );
  }
  return documents.sort((a, b) => a.tag.length - b.tag.length || a.tag.localeCompare(b.tag));
}

async function readDocument(
  document: DocumentDetail,
  instruction: string,
  chunkChars: number,
  ask: (input: Parameters<AnalysisProvider['extract']>[0]) => Promise<Reply>,
): Promise<Reading> {
  const all = chunkSegments(document.segments, chunkChars);
  const chunks = all.slice(0, MAX_CHUNKS);
  const notices: Notice[] =
    all.length > chunks.length
      ? [
          {
            code: 'document_truncated',
            message: `${document.name} is very long. Only the first ${chunks.at(-1)?.at(-1)?.ordinal ?? 0} lines were analysed.`,
            segment: null,
          },
        ]
      : [];
  const source = { id: document.id, name: document.name, kind: document.kind };
  const results = await Promise.allSettled(
    chunks.map(async (segments) =>
      checkClaims(
        parseReply(claimsSchema, await ask({ instruction, document: source, segments })),
        document.id,
        // Only the part that was sent: a claim about any other line is a guess.
        segments,
      ),
    ),
  );
  const failures = results.filter((result) => result.status === 'rejected');
  for (const { reason } of failures) if (!(reason instanceof ProviderError)) throw reason;
  if (failures.length > 0) {
    const part = failures.length < results.length ? `Part of ${document.name}` : document.name;
    notices.push({
      code: 'document_not_analysed',
      message: `${part} could not be analysed. ${failures[0]?.reason.message}`,
      segment: null,
    });
  }
  const checked = results.flatMap((result) => (result.status === 'fulfilled' ? result.value : []));
  const currency = onlyCurrency(document.segments.map((segment) => segment.text));
  const facts = unique(checked.flatMap(({ fact }) => (fact ? withCurrency(fact, currency) : [])));
  if (facts.length > MAX_FACTS) {
    notices.push({
      code: 'facts_truncated',
      message: `${document.name} states ${facts.length} facts. Only the first ${MAX_FACTS} were compared.`,
      segment: null,
    });
  }
  return {
    document,
    facts: facts.slice(0, MAX_FACTS),
    rejected: checked.flatMap(({ rejection }) => rejection ?? []).slice(0, MAX_FACTS),
    notices,
    failed: failures.length > 0,
  };
}

function checkClaims(reply: ClaimsReply, documentId: string, segments: DocumentDetail['segments']) {
  return reply.claims.map((raw): { fact?: DraftFact; rejection?: DraftRejection } => {
    const field = resolveField(raw);
    const claim: Claim = { ...raw, field: field.id, type: field.type };
    const { checks, citation } = verify(claim, documentId, segments);
    const normalized = normalise(claim.type, claim.value);
    if (!citation || normalized === null) {
      return {
        rejection: {
          documentId,
          field: field.label,
          value: raw.value,
          quote: raw.quote,
          segment: raw.segment,
          checks,
        },
      };
    }
    return {
      fact: {
        field: field.id,
        label: field.label,
        category: field.category,
        valueType: field.type,
        value: raw.value.trim(),
        normalized,
        period: normalisePeriod(raw.period),
        entity: raw.entity,
        labelStated: raw.label !== null,
        citation,
      },
    };
  });
}

function resolveField(raw: ClaimsReply['claims'][number]) {
  const known = fieldById(raw.field);
  if (known) return known;
  if (raw.field === 'obligation') {
    return { id: 'obligation', label: 'Obligation', category: 'obligation', type: 'text' } as const;
  }
  const label = raw.label ?? UNNAMED.label;
  return { id: customFieldId(label), label, category: 'other', type: raw.type } as const;
}

/** "9,750,000" under "Reporting currency: EUR" is euros. */
const withCurrency = (fact: DraftFact, currency: string | null): DraftFact =>
  fact.valueType === 'money' && currency
    ? { ...fact, normalized: fact.normalized.replace(/^\?/, currency) }
    : fact;

/** A name on every page is one fact. The first place it appears is the one cited. */
function unique(facts: DraftFact[]): DraftFact[] {
  const seen = new Set<string>();
  return facts.filter((fact) => {
    const key = [fact.field, fact.period, fact.entity, fact.normalized].join('|');
    return seen.has(key) ? false : seen.add(key);
  });
}
