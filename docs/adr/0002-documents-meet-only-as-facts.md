# 2. Documents are read apart and meet only as facts

The brief rules out putting every document in one prompt. Beyond that rule, a combined prompt makes it
possible for a value from one document to be credited to another, and lets text in one influence how the
others are read.

**Decision.** An extraction call contains part of one document. The planning and interpreting calls contain
no document text at all, only names, and then verified facts.

**Consequences.** More calls, though they run in parallel. Hidden instructions in a document can affect only
the claims from that document, and those still have to be quoted from it. The cost is that a relationship
expressed only in prose across two documents ("as set out in the letter") is not followed.
