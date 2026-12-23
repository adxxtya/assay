# Six-minute walkthrough

```bash
pnpm dev     # then open http://localhost:5173
```

If you have been trying things already, stop it and run `pnpm db:reset` for an empty start.

**1. Four documents that disagree (1 min).** Choose _One applicant, four documents_. A PDF form, a text letter,
a CSV and a scanned image have been read, each into numbered lines. The licence shows how sure the OCR was.
Press _Analyse 4 documents_. The headline is a count made by code: 5 conflicts. Each
document is shown small, yellow where a value was used and red where it is in dispute.

**2. Follow one to its source (1 min).** Open _Conflicts_. The licence numbers differ by two swapped
digits, ringed in both. Under Revenue, click _EUR 4.6 million_: the bank letter opens with the words marked, across
the two lines they are split over. Press Escape to go back to the value you clicked.

**3. What was not called a conflict (30 sec).** Open _Comparison_ and choose _In several documents_. "IE 604417" and "IE604417" agree.
So do the bank's rounded 4.6 million and the accounts' 4,580,000, which is why the revenue note names only the
gaps against the form.

**4. Facts and interpretation (45 sec).** Open _Interpretation_. Violet marks everything written by a model, or by rules
standing in for one, and it says which. It was given the checked facts and never the documents. Each finding
links to its evidence, and figures that were worked out say so.

**5. Make it lie (1 min).** Choose _Ask something else_, turn on _Stress test_ and run again. False claims are planted in every document's
reply: a changed digit, a line that does not exist, a real value offered for the wrong field. Open _Checks_: eight are
rejected, each with the check that caught it. The conflicts are still the same five. This is the most important part of
the demo.

**6. Different companies (45 sec).** From _New analysis_, load _Three companies_. Different revenue here is
a comparison and not a conflict, so the figures are drawn to one scale. _Checks_ says what was assumed.

**7. Things it will not do (1 min).** Ask _Should we approve this applicant?_ It declines and offers what it can
do. Then load _Files that should fail_: six refusals, six different reasons, and one document whose hidden
instructions were read as text.

**If there is time:** _Copy report_ and _Copy table as CSV_ keep the source of every value. _Past analyses_
reopens any run. Deleting a document removes every analysis that quoted it.
