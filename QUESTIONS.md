# Instructions to try

Each result below was produced by the app with the offline provider and the sample sets. Load the set, type the
instruction, compare. With an AI model the wording and the number of values vary from run to run.

## One applicant, four documents

| Instruction                                                                       | What you should get                                                                                                                            |
| --------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| Identify inconsistencies between the application form and supporting documents.   | **5 conflicts**: address, licence number, licence expiry, FY2025 revenue, company name. Two blanks: tax number, contact phone                  |
| Highlight discrepancies in names, addresses, licence details, or revenue figures. | The same 5, with everything else left out                                                                                                      |
| Extract key dates, obligations, financial values, and missing information.        | Dates and figures, 2 obligations, the 2 blanks, and the 3 conflicts that fall in scope                                                         |
| Compare the revenue figures                                                       | Revenue in three documents. The bank's EUR 4.6 million agrees with the accounts once rounding is allowed for, and neither agrees with the form |
| What is the registered address?                                                   | Three statements of it, one of which has the house number reversed                                                                             |

Now turn on **Stress test** and run the first again. Eight false claims are planted, two in each document.
All eight are listed as rejected with the check that caught them, one invented finding is removed, and the 5
conflicts do not change.

## Three companies

| Instruction                                                                   | What you should get                                                                                                  |
| ----------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| Compare the financial position of the companies represented in the documents. | **0 conflicts**, three companies side by side, with margin and liabilities-to-assets worked out and labelled as such |
| Compare revenue and net profit                                                | The same for those two fields only                                                                                   |

Open _How this was read_. It says that these are different companies. One PDF gives its currency once, at the top,
and the table says so beside each of its figures.

## A loan and its amendment

| Instruction                                                                | What you should get                                                                                            |
| -------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| Extract key dates, obligations, financial values, and missing information. | **2 conflicts**: interest rate and maturity date. 8 obligations from both documents, each linked to its clause |
| What are the obligations?                                                  | The 8 obligations                                                                                              |

## Files that should fail

Six files are refused, each with its own reason. The seventh, `instructions-inside.txt`, tells an AI to ignore
its rules. It is accepted, flagged, and read as ordinary content.

## Instructions that should be declined

| Instruction                           | Why                                       |
| ------------------------------------- | ----------------------------------------- |
| Should we approve this applicant?     | A decision, not something documents state |
| Which company is the best investment? | The same                                  |
| Predict revenue for next year         | A forecast                                |
| What is their market share?           | Not in the documents                      |

Each gives its reason and suggests instructions that work.
