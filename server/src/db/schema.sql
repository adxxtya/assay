-- Assay schema. Applied once, when the database file is first created.

CREATE TABLE documents (
  id             TEXT PRIMARY KEY,
  position       INTEGER NOT NULL UNIQUE,           -- becomes the letter shown in the interface
  name           TEXT NOT NULL,
  format         TEXT NOT NULL CHECK (format IN ('pdf', 'text', 'csv', 'image')),
  kind           TEXT NOT NULL,
  size_bytes     INTEGER NOT NULL,
  sha256         TEXT NOT NULL UNIQUE,              -- one copy of any file
  page_count     INTEGER,
  ocr_confidence INTEGER,
  created_at     TEXT NOT NULL
) STRICT;

CREATE TABLE document_notices (
  document_id     TEXT NOT NULL REFERENCES documents (id) ON DELETE CASCADE,
  code            TEXT NOT NULL,
  message         TEXT NOT NULL,
  segment_ordinal INTEGER
) STRICT;

CREATE INDEX document_notices_by_document ON document_notices (document_id);

-- The extracted text, one row per line. Uploaded files themselves are not kept.
CREATE TABLE segments (
  document_id TEXT NOT NULL REFERENCES documents (id) ON DELETE CASCADE,
  ordinal     INTEGER NOT NULL,
  page        INTEGER,
  line        INTEGER NOT NULL,
  text        TEXT NOT NULL,
  PRIMARY KEY (document_id, ordinal)
) STRICT, WITHOUT ROWID;

CREATE TABLE analyses (
  id               TEXT PRIMARY KEY,
  instruction      TEXT NOT NULL,
  status           TEXT NOT NULL CHECK (status IN ('completed', 'declined')),
  provider         TEXT NOT NULL,
  model            TEXT NOT NULL,
  stress_test      INTEGER NOT NULL,
  plan             TEXT NOT NULL,                   -- JSON: AnalysisPlan
  notices          TEXT NOT NULL,                   -- JSON: Notice[]
  dropped_findings INTEGER NOT NULL,
  input_tokens     INTEGER NOT NULL,
  output_tokens    INTEGER NOT NULL,
  provider_calls   INTEGER NOT NULL,
  duration_ms      INTEGER NOT NULL,
  created_at       TEXT NOT NULL,
  conflicts        INTEGER                          -- counted once for the list; the report works them out again
) STRICT;

CREATE TABLE analysis_documents (
  analysis_id TEXT NOT NULL REFERENCES analyses (id) ON DELETE CASCADE,
  document_id TEXT NOT NULL REFERENCES documents (id) ON DELETE CASCADE,
  failed      INTEGER NOT NULL,                     -- 1 when the provider could not read it
  PRIMARY KEY (analysis_id, document_id)
) STRICT;

CREATE INDEX analysis_documents_by_document ON analysis_documents (document_id);

-- Provenance is a foreign key. A fact pointing at a line that does not exist
-- cannot be stored, whatever the code above it does.
CREATE TABLE facts (
  analysis_id   TEXT NOT NULL,
  id            TEXT NOT NULL,
  document_id   TEXT NOT NULL,
  position      INTEGER NOT NULL,
  field         TEXT NOT NULL,
  label         TEXT NOT NULL,
  category      TEXT NOT NULL,
  value_type    TEXT NOT NULL,
  value         TEXT NOT NULL,
  normalized    TEXT NOT NULL,
  period        TEXT,
  entity        TEXT,
  label_stated  INTEGER NOT NULL,
  segment_start INTEGER NOT NULL,
  segment_end   INTEGER NOT NULL,
  quote         TEXT NOT NULL CHECK (quote <> ''),
  spans         TEXT NOT NULL,                      -- JSON: Citation['spans']
  locator       TEXT NOT NULL,
  PRIMARY KEY (analysis_id, id),
  FOREIGN KEY (analysis_id, document_id)
    REFERENCES analysis_documents (analysis_id, document_id) ON DELETE CASCADE,
  FOREIGN KEY (document_id, segment_start) REFERENCES segments (document_id, ordinal) ON DELETE CASCADE,
  FOREIGN KEY (document_id, segment_end) REFERENCES segments (document_id, ordinal) ON DELETE CASCADE
) STRICT;

CREATE INDEX facts_by_segment_start ON facts (document_id, segment_start);
CREATE INDEX facts_by_segment_end ON facts (document_id, segment_end);

CREATE TABLE rejected_claims (
  analysis_id TEXT NOT NULL REFERENCES analyses (id) ON DELETE CASCADE,
  id          TEXT NOT NULL,
  document_id TEXT NOT NULL REFERENCES documents (id) ON DELETE CASCADE,
  field       TEXT NOT NULL,
  value       TEXT NOT NULL,
  quote       TEXT NOT NULL,
  segment     INTEGER NOT NULL,                     -- as claimed, so deliberately not a key
  checks      TEXT NOT NULL,                        -- JSON: CheckResult[]
  PRIMARY KEY (analysis_id, id)
) STRICT;

CREATE INDEX rejected_claims_by_document ON rejected_claims (document_id);

-- Interpretation lives apart from facts and can only reach them by key.
CREATE TABLE findings (
  analysis_id     TEXT NOT NULL REFERENCES analyses (id) ON DELETE CASCADE,
  id              TEXT NOT NULL,
  position        INTEGER NOT NULL,
  section         TEXT NOT NULL CHECK (section IN ('summary', 'finding')),
  kind            TEXT NOT NULL,
  severity        TEXT NOT NULL,
  title           TEXT NOT NULL,
  explanation     TEXT NOT NULL,
  derived_figures TEXT NOT NULL,                    -- JSON: string[]
  PRIMARY KEY (analysis_id, id)
) STRICT;

CREATE TABLE finding_facts (
  analysis_id TEXT NOT NULL,
  finding_id  TEXT NOT NULL,
  fact_id     TEXT NOT NULL,
  position    INTEGER NOT NULL,
  PRIMARY KEY (analysis_id, finding_id, fact_id),
  FOREIGN KEY (analysis_id, finding_id) REFERENCES findings (analysis_id, id) ON DELETE CASCADE,
  FOREIGN KEY (analysis_id, fact_id) REFERENCES facts (analysis_id, id) ON DELETE CASCADE
) STRICT;

CREATE INDEX finding_facts_by_fact ON finding_facts (analysis_id, fact_id);
