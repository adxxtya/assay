# How this was built

## AI tools used

| Tool                                 | Used for                                                  |
| ------------------------------------ | --------------------------------------------------------- |
| Claude Code, running Claude Opus 5.6 | Design, code, tests, sample documents and these documents |
| Claude Code sub-agents               | Four independent reviews of the finished code             |
| A commit-time security review plugin | Automatic findings on each commit                         |

The code in this repository was written by Claude Code. No AI service is called when the app runs with its
default settings. With a key, it calls OpenAI.

## What happened, in order

1. **The brief and a reference.** The assistant was given the assignment and a different project that another
   candidate had submitted for the same kind of exercise. The shape of that submission was followed: one-command
   start, a set of verified prompts, a demo script, decision records, a process note. Its interface and code were
   not. Different problem, different design.
2. **The pipeline, before any interface.** Extraction, verification and comparison were built first and run
   against the sample sets through the API.
3. **Tests that attack the claim.** The central promise is that nothing unsupported is shown, so most server
   tests try to get something unsupported through.
4. **The interface, judged from screenshots.** It was run, looked at and changed. The interpretation moved below
   the evidence, the source view took over the document list's place, and refused files moved to where they
   would be seen.
5. **Independent review**, then fixes. See below.
6. **The interface, again.** The person submitting this rejected the first one as too simple and not specific to
   the job, and asked for several pages. It was redesigned around what a person checking a case file does: lay the
   documents out, line up the values that disagree, mark the difference, look at the page.
7. **A live model.** An OpenAI provider was added and run on every sample set with three models. The question box
   moved to the foot of the page and the sample documents were redrawn to look like a form, a letter and a licence.

## What checking found

Problems that reading the code had not shown:

| Found by                                      | Problem                                                                                                     | Now                                                                                           |
| --------------------------------------------- | ----------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| A test that records what the provider is sent | Whole documents were reaching the planning and interpreting calls                                           | Only names, kinds and verified facts do                                                       |
| A property-based test                         | Lower-casing `İ` changes a text's length and shifted highlights                                             | Case folding keeps the length                                                                 |
| Timing a hostile input                        | 1,000 company names took 64 seconds to group                                                                | Under 5 seconds for twice as many mentions                                                    |
| Running `pnpm dev`                            | On Windows the file watcher restarted the API every time the database was written                           | Only source files are watched                                                                 |
| Running it in another environment             | A stray `PORT` variable moved the API to the wrong port                                                     | Named `API_PORT`                                                                              |
| Looking at the screen                         | The interface said "Written by AI" when rules had written it                                                | It names what wrote it                                                                        |
| Opening it at phone width                     | The page scrolled sideways                                                                                  | Covered by a browser test                                                                     |
| Review: breaking the pipeline                 | A quote that stopped early passed "EUR 4.6" off as the whole of "EUR 4.6 million"                           | The line around the quote is read as well                                                     |
| Review: breaking the pipeline                 | "EUR 1 million" and "EUR 500,000" were said to agree, as rounding                                           | Rounding is allowed up to 2%                                                                  |
| Review: breaking the pipeline                 | Two years in one set of accounts, or two addresses on one invoice, were called conflicts                    | Grouped by year, and by what a document may name twice                                        |
| Review: breaking the pipeline                 | An older run could finish late and replace the report on screen                                             | A finished run never replaces what is being read                                              |
| Review: the interface                         | On a phone, _Analyse_ seemed to do nothing, and the source covered the value that opened it                 | The report opens as its own page, and the source below the value                              |
| Looking at the redesign                       | The chart comparing companies left out a year in which one made a loss, without saying so                   | Losses are drawn, to the left of zero                                                         |
| Running a live model                          | Two details without a name, from different documents, were called a conflict                                | Values without a name are never compared                                                      |
| Running a live model                          | "Licensee" was sometimes not read as the company name, because the prompt listed only five names a field    | It lists them all                                                                             |
| Reading the redrawn licence back              | OCR read "H91" as "Hg1" in a serif typeface, and a crest as a line of text                                  | The sample uses a plain typeface, and lines without a letter or digit are dropped             |
| Commit security review                        | A copied table could carry a spreadsheet formula, and a copied report a link                                | Both are escaped                                                                              |
| Commit security review                        | The fix for brackets and ranges had gaps of its own, twice                                                  | Tightened, with a test for each case                                                          |
| Review: attacking the API                     | Reads had no rate limit, though reopening an analysis is real work                                          | Limited, at ten times the rate for writes                                                     |
| Review: attacking the API                     | Two uploads of one file at once were said to fail                                                           | They do not. A test now shows it                                                              |
| Review: attacking the tests                   | Four tests still passed with the behaviour they name removed, one of them the browser test for late results | Rewritten, and each shown to fail without its behaviour                                       |
| Review: attacking the tests                   | 55 of 108 deliberate faults went unnoticed, among them the check on unknown host names                      | The most serious now have a test. OCR quality thresholds and some size limits still have none |

## Decisions made personally

These were mine, and the work changed course because of them:

- **Reject the first interface.** It worked, but it was too simple and could have belonged to any tool. I asked for a
  design specific to this use, spread over separate pages.
- **Put the question at the foot of the page, as in a chat.**
- **Make the samples look like real paperwork.** The form, the letter, the table and the licence were redrawn, in the
  files and on the page.
- **Use OpenAI for the live model, and a medium or low cost one.** The default went from `gpt-6.2-sol` to
  `gpt-6.1-terra`, which costs half as much and found the same conflicts.
- **Follow the structure of the reference submission, not its design.**

The architecture was proposed by Claude Code, including the choice to let code and not the model decide what counts
as a fact. The reasons are in [docs/adr](docs/adr).

## Time and cost

The first commit was at 23:08 on 22 December 2026 and the first version was finished shortly after midnight. The
interface was redesigned, and OpenAI added, on the morning of 23 December. Reading the brief
and the reference came before the first commit. The token cost was not recorded.
