# Six-minute walkthrough

```bash
pnpm dev     # then open http://localhost:5173
```

If you have been trying things already, stop it and run `pnpm db:reset` for an empty start.

**1. Four documents that disagree (1 min).** Choose _One applicant, four documents_. A PDF form, a text letter,
a CSV and a scanned image have been read, each into numbered lines. The licence shows how sure the OCR was.
Press _Analyse 4 documents_. The headline is a count made by code: 5 conflicts.

**2. Follow one to its source (1 min).** In the Revenue row, click _EUR 4.6 million_. The bank letter opens with
the words marked, across the two lines they are split over. Then click _41 Quay Street_ in the address row and
_14 Quay Street_ beside it. Press Escape to go back to the value you clicked.

**3. What was not called a conflict (30 sec).** Choose _In several documents_. "IE 604417" and "IE604417" agree.
So do the bank's rounded 4.6 million and the accounts' 4,580,000, which is why the revenue note names only the
gaps against the form.

**4. Facts and interpretation (45 sec).** The violet section is the only part written by a model, or by rules
standing in for one, and it says which. It was given the checked facts and never the documents. Each finding
links to its evidence, and figures that were worked out say so.

**5. Make it lie (1 min).** Turn on _Stress test_ and run again. False claims are planted in every document's
reply: a changed digit, a line that does not exist, a real value offered for the wrong field. Eight are
rejected, with the check that caught each. The answer above does not change. This is the most important part of
the demo.

**6. Different companies (45 sec).** Load _Three companies_ from _Sample sets_. Different revenue here is a
comparison and not a conflict. Open _How this was read_ for what was assumed.

**7. Things it will not do (1 min).** Ask _Should we approve this applicant?_ It declines and offers what it can
do. Then load _Files that should fail_: six refusals, six different reasons, and one document whose hidden
instructions were read as text.

**If there is time:** _Copy report_ and _Copy table as CSV_ keep the source of every value. _Past analyses_
reopens any run. Deleting a document removes every analysis that quoted it.
