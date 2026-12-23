# Three-minute walkthrough

```bash
pnpm db:reset   # an empty start
pnpm dev        # then open http://localhost:5173
```

With a key in `.env` the side bar names the model, and an analysis takes 20 to 30 seconds. Without one everything
below works the same in a moment, with rules in place of the model.

**1. The problem (0:00 to 0:15).** On the first page, two licence numbers differ by two swapped digits. That is the
kind of thing a person misses and a fluent AI answer hides.

**2. Load and ask (0:15 to 0:50).** Choose _One applicant, four documents_: a PDF form, a letter, a CSV and a scan.
Press _Analyse 4 documents_. While it runs, each sheet shows that it is being read on its own. The documents are
never put into one prompt.

**3. The conflicts (0:50 to 1:20).** The headline, 5 conflicts, is counted by code. Open _Conflicts_. Under Licence
number the swapped digits are ringed. Under Revenue, click _EUR 4.6 million_: the bank letter opens with the words
marked, across the two lines they are split over.

**4. Facts and interpretation (1:20 to 1:35).** Open _Interpretation_. Violet is what the model wrote. It was given
the checked facts, never the documents, and each finding links to its evidence.

**5. Make it lie (1:35 to 2:35).** _Ask something else_, turn on _Stress test_, choose _Find what disagrees_ and run.
Open _Checks_: eight planted claims are rejected, each with the check that caught it. This is the most important
part.

**6. What it will not do (2:35 to 2:50).** Ask _Should we approve this applicant?_ It declines and offers what it can
do.

**7. Close (2:50 to 3:00).** _Copy report_ keeps the source of every value.

**If there is time:** _Three companies_ are compared and not called conflicts. _Files that should fail_ gives six
refusals with six different reasons.
