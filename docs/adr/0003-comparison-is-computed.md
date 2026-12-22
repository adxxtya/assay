# 3. Agreement and conflict are computed, not judged by a model

**Decision.** Values are normalised by type and compared in code. Whether two documents conflict does not
depend on the provider, and running it twice gives the same answer.

Documents are grouped by company first, because whether a difference matters depends on it: two companies
with different revenue is the point of a comparison, and one company with two revenues is a problem.

**Consequences.** The rules can be read and tested. They only know the types they were written for, so free
text that means the same thing in different words is reported as different. Grouping tolerates misspelt names
and matches on registration number, and says so under _How this was read_ when it had to assume.
