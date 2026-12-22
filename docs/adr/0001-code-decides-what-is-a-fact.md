# 1. Code decides what counts as a fact

A model asked to copy a figure from a document usually does. When it does not, nothing in its reply says so.
Asking it to be careful, or to rate its own confidence, leaves the same component marking its own work.

**Decision.** Everything a provider extracts is a claim until ordinary code has checked it against the one
document it was read from. A failed claim is shown as rejected, with the check that failed, and is used
nowhere else.

**Consequences.** Values must be copied, not paraphrased, so a true statement the model rewords is rejected.
That is the right way round for a tool whose output is meant to be relied on. The checks prove a value is in
the document; they do not prove the document is right.

The _Stress test_ switch plants false claims in the provider's reply, so the checks can be seen working
rather than taken on trust.
