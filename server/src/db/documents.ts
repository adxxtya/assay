import type {
  DocumentDetail,
  DocumentFormat,
  DocumentKind,
  DocumentSummary,
  Notice,
  Segment,
} from '@assay/shared';
import type { Database } from './database.ts';

interface DocumentRow {
  id: string;
  position: number;
  name: string;
  format: DocumentFormat;
  kind: DocumentKind;
  size_bytes: number;
  sha256: string;
  page_count: number | null;
  ocr_confidence: number | null;
  created_at: string;
  segment_count: number;
  character_count: number;
}

export type NewDocument = Omit<DocumentDetail, 'tag' | 'segmentCount' | 'characterCount'>;

const SELECT = `
  SELECT d.*,
    (SELECT count(*) FROM segments s WHERE s.document_id = d.id) AS segment_count,
    (SELECT coalesce(sum(length(s.text)), 0) FROM segments s WHERE s.document_id = d.id) AS character_count
  FROM documents d`;

/** 0 is A, 25 is Z, 26 is AA. */
export function tagFor(position: number): string {
  const letter = String.fromCharCode(65 + (position % 26));
  return position < 26 ? letter : tagFor(Math.floor(position / 26) - 1) + letter;
}

export class DocumentStore {
  readonly #db: Database;
  constructor(db: Database) {
    this.#db = db;
  }

  list(): DocumentSummary[] {
    return this.#db
      .all<DocumentRow>(`${SELECT} ORDER BY d.position`)
      .map((row) => this.#summary(row));
  }

  find(id: string): DocumentDetail | null {
    const row = this.#db.get<DocumentRow>(`${SELECT} WHERE d.id = ?`, id);
    if (!row) return null;
    const segments = this.#db.all<Segment>(
      'SELECT ordinal, page, line, text FROM segments WHERE document_id = ? ORDER BY ordinal',
      id,
    );
    return { ...this.#summary(row), segments };
  }

  findByHash(sha256: string): DocumentSummary | null {
    const row = this.#db.get<DocumentRow>(`${SELECT} WHERE d.sha256 = ?`, sha256);
    return row ? this.#summary(row) : null;
  }

  add(document: NewDocument): void {
    this.#db.transaction(() => {
      const last = this.#db.get<{ position: number }>(
        'SELECT coalesce(max(position), -1) AS position FROM documents',
      );
      this.#db.insert('documents', [
        {
          id: document.id,
          position: (last?.position ?? -1) + 1,
          name: document.name,
          format: document.format,
          kind: document.kind,
          size_bytes: document.sizeBytes,
          sha256: document.sha256,
          page_count: document.pageCount,
          ocr_confidence: document.ocrConfidence,
          created_at: document.createdAt,
        },
      ]);
      this.#db.insert(
        'segments',
        document.segments.map((segment) => ({ document_id: document.id, ...segment })),
      );
      this.#db.insert(
        'document_notices',
        document.notices.map((notice) => ({
          document_id: document.id,
          code: notice.code,
          message: notice.message,
          segment_ordinal: notice.segment,
        })),
      );
    });
  }

  /** Erases the text and every analysis that quoted it, not just the listing. */
  remove(id: string): boolean {
    return this.#db.transaction(() => {
      this.#db.run(
        'DELETE FROM analyses WHERE id IN (SELECT analysis_id FROM analysis_documents WHERE document_id = ?)',
        id,
      );
      return this.#db.run('DELETE FROM documents WHERE id = ?', id) > 0;
    });
  }

  #summary(row: DocumentRow): DocumentSummary {
    return {
      id: row.id,
      tag: tagFor(row.position),
      name: row.name,
      format: row.format,
      kind: row.kind,
      sizeBytes: row.size_bytes,
      sha256: row.sha256,
      pageCount: row.page_count,
      segmentCount: row.segment_count,
      characterCount: row.character_count,
      ocrConfidence: row.ocr_confidence,
      notices: this.#db.all<Notice>(
        'SELECT code, message, segment_ordinal AS segment FROM document_notices WHERE document_id = ? ORDER BY rowid',
        row.id,
      ),
      createdAt: row.created_at,
    };
  }
}
