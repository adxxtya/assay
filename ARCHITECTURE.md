# Architecture

```mermaid
flowchart LR
  U[Upload] --> V[Validate by content]
  V --> X[Extract in a killable thread]
  X --> S[(Lines with page and line number)]
  S --> E1[Read document A]
  S --> E2[Read document B]
  S --> E3[Read document C]
  I[Instruction] --> P[Plan]
  P --> E1 & E2 & E3
  E1 & E2 & E3 --> K{Seven checks, in code}
  K -- fail --> R[Rejected, shown with the reason]
  K -- pass --> F[(Facts)]
  F --> C[Compare, in code]
  C --> N[Interpret: sees facts only]
  N --> G{Every finding cites a fact?}
  G -- no --> D[Dropped and counted]
  G -- yes --> O[Report]
  C --> O
```

The AI provider is called for three things: planning, extraction and interpretation. Everything between
them is ordinary code, and code has the last word on what is shown.

## Layout

| Where                 | What                                                                              |
| --------------------- | --------------------------------------------------------------------------------- |
| `shared/`             | Types and limits both sides use. The only thing the client knows about the server |
| `server/src/intake`   | What a file must be to get in                                                     |
| `server/src/extract`  | PDF, text, CSV and image to numbered lines                                        |
| `server/src/facts`    | Verification, normalising, comparison, gaps. No model, no I/O                     |
| `server/src/llm`      | The provider interface and its two implementations                                |
| `server/src/pipeline` | The order things happen in                                                        |
| `server/src/db`       | Schema and the two stores                                                         |
| `server/src/routes`   | HTTP                                                                              |
| `client/src`          | The interface. React and plain CSS, one file per page in `pages`                  |

## The pipeline

**Intake.** A file's type is decided by its bytes, not its name. It is parsed in a worker thread with a
deadline, a memory ceiling and an empty environment, and killed if it overruns. What comes out is a list of
lines, each with its page and line number. The file is then discarded; only text and a hash are kept.

**Plan.** The instruction becomes a small structure: which sections to show, which fields matter, or a
reason to decline. The provider sees document names here, not contents.

**Extract.** Each document is read alone. Long ones are split between lines, with a small overlap, and each
part is a separate call. No call ever contains two documents. A claim is a field, a value, a line number and
a quote.

**Verify.** Seven checks per claim, in [`verify.ts`](server/src/facts/verify.ts): the line exists, the quote
is there word for word, the value is inside the quote and is the whole figure ("4.6" is not "4.6 million", even when
the quote stops there, because the line around it is read too),
the label means the field it is offered for, any period and company named are in the document, and the value
parses as its type. The citation is rebuilt from the document, so the highlighted words are the document's
own and not the model's copy.

**Compare.** Documents are grouped by company first. Two companies with different revenue are a comparison;
one company with two revenues is a discrepancy. Values are normalised by type, so "Limited" and "Ltd" agree
and "EUR 4.6 million" agrees with 4,580,000 because it was rounded.

**Interpret.** The provider gets the verified facts and the comparison, and writes a summary and findings
that cite facts by id. It is never given document text.

**Ground.** A finding that cites nothing real is dropped. So is a "discrepancy" the comparison did not find.
Figures in a finding that appear in no cited fact are labelled as worked out rather than quoted.

## Data

The schema is [`schema.sql`](server/src/db/schema.sql). Provenance is a foreign key: a fact points at the
first and last line it came from, and a finding points at facts, so an uncited one cannot be stored. The
comparison, the gaps and the assumptions are worked out when an analysis is read rather than stored, which
means they cannot drift from the facts. A finished analysis is read back from the database before it is sent,
so what you see first and what you reopen later are the same.

Deleting a document deletes its text and every analysis that quoted it.

## API

| Method and path                              |                                                                                 |
| -------------------------------------------- | ------------------------------------------------------------------------------- |
| `GET /api/health`                            | Status and the provider in use                                                  |
| `GET /api/documents`, `POST /api/documents`  | List; upload (`files`, multipart). Reports what was refused and why             |
| `GET`, `DELETE /api/documents/:id`           | With its lines; delete                                                          |
| `GET /api/samples`, `POST /api/samples/:id`  | Sample sets, loaded through the normal intake                                   |
| `GET /api/analyses`, `GET /api/analyses/:id` | History                                                                         |
| `POST /api/analyses`                         | Runs one. Replies with a line of JSON per stage as it finishes, then the result |

Errors are always `{ code, message, requestId }`. Details go to the server log only.

## Decisions

Recorded one per file in [`docs/adr`](docs/adr).
