# Assay

Upload several documents, say what you want to know, and get one report in which every value opens the exact
line it came from.

```bash
pnpm install
pnpm dev        # http://localhost:5173
```

Node 22.18 or newer. No database to install, no Docker, no API key. Choose _One applicant, four documents_
and press _Analyse_. More in [SETUP.md](SETUP.md), and a six-minute walkthrough in [DEMO.md](DEMO.md).

![Four documents on the desk, with the question box below them](docs/desk.png)

![Conflicts lined up with the differing characters ringed, beside the source document](docs/assay.png)

## The idea

Asking a model to compare documents gives a fluent answer and no way to tell which parts are true. Assay
treats what a model says as a claim. Code checks each claim against the document it came from, and code
decides whether documents agree. The model reads and explains. It does not get the last word on either.

Turn on **Stress test** to see this: false claims are planted in the model's replies, and the report shows each
one being caught.

## What it does

- Reads PDF, TXT, Markdown, CSV, PNG and JPG, several at a time. Images go through OCR on the machine.
- Takes an instruction in plain words and narrows the report to it, or declines when documents cannot answer.
- Reads each document on its own, then compares the results across all of them.
- Lines up the values that conflict and rings exactly what differs, down to two swapped digits.
- Reports a comparison table, missing information, key values, obligations and a summary.
- Shows the source for every value: document, page, line and the highlighted words.
- Keeps extracted facts, computed comparison and AI interpretation visibly apart.
- Copies the report as Markdown, the table as CSV, or everything as JSON.
- Refuses empty, damaged, mislabelled and unsupported files, one by one, with the reason.
- Gives every document, analysis and part of a report its own address, so any of them can be linked to.
- Keeps past analyses, and erases them when a document they quote is deleted.

[QUESTIONS.md](QUESTIONS.md) lists instructions to try and the result each one gives.

## How it works

Validate, extract text, plan, read each document separately, verify, compare, interpret, verify again. Steps in
between the model calls are plain code. [ARCHITECTURE.md](ARCHITECTURE.md) has the diagram and the detail, and
[docs/adr](docs/adr) the reasons.

React 19 and Vite, Express 5 on Node running TypeScript directly, SQLite, `unpdf` for PDF and Tesseract for
OCR. Three providers share one interface: offline rules (the default), OpenAI and Claude.

## Assumptions

- One person uses it on their own machine, so there are no accounts.
- Documents are in English, and dates written as numbers are day first. The report says when that was assumed.
- Documents naming different companies are compared; documents naming the same one should agree.
- A figure without a currency takes the only one its document names. One without a year is compared with the
  latest. The report says when either happened.
- When documents disagree, the report shows both. It does not pick the right one.

## Security

- A file's type is decided by its contents. Size, count, pages, pixels and extracted text all have limits.
- Files are parsed in a separate thread with a deadline, a memory limit and no access to environment variables.
  They are never written to disk.
- Text in a document is data. It can only produce claims about that document, which still have to be quoted from
  it, and text that addresses an AI is flagged.
- The API listens on this machine only, and refuses requests from other sites and unknown host names.
- SQL is parameterised, replies are checked against a schema, and errors carry an id instead of details.
- Copied tables cannot run as spreadsheet formulas, and copied reports cannot carry links or HTML from a document.
- With the offline provider nothing leaves the machine. With OpenAI or Claude, document text
  goes to that company, and the side bar says so. OpenAI is asked to store nothing.

## Known limitations

- **The offline provider is not an AI model.** It reads labelled fields, table rows and some sentence patterns.
  Free-flowing prose will yield little, and a table headed "£'000" is read as written, not multiplied. The interface says that rules wrote the interpretation.
- **An AI model does not give the same answer twice.** With `gpt-6.1-terra` the first sample set gave the same five
  conflicts in every one of the last five runs, but an earlier prompt once missed one. Values that are shown are
  always checked. Values that are missed are not noticed.
- **The Claude provider has not been run against the live API.** It is tested against a local stand-in.
- With an AI model, the wording of a finding could be swayed by text inside a quoted value. The facts, the comparison
  and which conflicts exist could not.
- The checks prove that a value is in the document. They do not prove that nothing was missed.
- A PDF without a text layer is refused, with advice to upload the page as an image. Handwriting is not supported.
- The source view shows extracted text, not the original page. Complex PDF tables can lose their columns.
- There are no Word or Excel files, no accounts, and no job queue: closing the page stops a running analysis.
- The parser's memory limit does not cover the WebAssembly memory used by OCR. Limits on image size and on how
  many run at once are what hold that down.

[PRODUCTION.md](PRODUCTION.md) says what would change before real use.

## Tests

`pnpm test` runs 224 server tests and 6 for the interface's logic. `pnpm test:e2e` runs 10 in a browser against the built app, with
accessibility checks. They use the real server, database and parsers. Only the hosted model is replaced.

## AI disclosure

Built with Claude Code. [MYPROCESS.md](MYPROCESS.md) says what it did and which decisions were mine.
