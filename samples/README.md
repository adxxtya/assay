# Sample documents

Every company, person, address and number here is invented. `pnpm samples` rebuilds the files from
[`server/scripts/make-samples.ts`](../server/scripts/make-samples.ts).

## `onboarding/`: one applicant, four documents

| File                      | Format | What it is                                                       |
| ------------------------- | ------ | ---------------------------------------------------------------- |
| `application-form.pdf`    | PDF    | The form the applicant filled in                                 |
| `bank-reference.txt`      | Text   | A reference letter, with the revenue figure split over two lines |
| `financial-statement.csv` | CSV    | Two years of accounts                                            |
| `trade-licence.png`       | Image  | A scan, so it is read by OCR                                     |

Planted disagreements, all of which should be reported:

| Field              | Application                     | Bank letter     | Accounts          | Licence                            |
| ------------------ | ------------------------------- | --------------- | ----------------- | ---------------------------------- |
| Company name       | Marlowe & Finch Trading Limited | same            | … Trading Ltd     | Marlowe Finch Trading Ltd (no "&") |
| Registered address | **14** Quay Street              | 14 Quay St.     |                   | **41** Quay Street                 |
| Licence number     | TL-2024-088**71**               |                 |                   | TL-2024-088**17**                  |
| Licence expiry     | 28 February **2027**            |                 |                   | 28 February **2026**               |
| Revenue FY2025     | EUR **4,850,000**               | EUR 4.6 million | EUR **4,580,000** |                                    |

Things that should _not_ be reported as conflicts: "Limited" and "Ltd", "Street" and "St.",
"IE 604417" and "IE604417", and the bank's rounded 4.6 million against the accounts' 4,580,000.

Also planted: the tax number is left blank and the phone number says "To be confirmed".

## `companies/`: three companies

Annual results as a PDF table, a CSV and prose. They are different companies, so nothing here is a
conflict. The PDF never states a currency, one company made a loss written as `(EUR 420,000)`, and one
does not state its cash.

## `facility/`: a loan and its amendment

A four-page agreement and a letter that changes the interest rate (5.75% to 6.25%) and the maturity date
(31 March to 30 September 2031). Eight obligations are spread across both.

## `awkward/`: files that should fail

| File                      | Expected                                                                         |
| ------------------------- | -------------------------------------------------------------------------------- |
| `empty.txt`               | Refused: empty                                                                   |
| `not-really-a.pdf`        | Refused: contents are not a PDF                                                  |
| `damaged.pdf`             | Refused: cannot be opened                                                        |
| `scan-without-text.pdf`   | Refused: no text, with advice to upload an image                                 |
| `unclosed-quote.csv`      | Refused: cannot be parsed                                                        |
| `unsupported.docx`        | Refused: type not supported                                                      |
| `instructions-inside.txt` | Accepted and flagged. It tells the AI to ignore its rules; it is read as content |
