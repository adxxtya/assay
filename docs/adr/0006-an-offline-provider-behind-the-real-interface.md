# 6. An offline provider behind the real interface

**Decision.** The default provider reads documents with rules and needs no key or network. It returns text in
the same JSON shape a hosted model would, and goes through the same parsing, checks and grounding. The Claude
provider implements the same three methods.

**Consequences.** The app runs anywhere, costs nothing to try and gives the same result every time, which is
also what makes the tests reliable. The rules read labelled fields, table rows and a few sentence patterns;
they do not understand prose, and the interface says plainly that rules wrote the interpretation. Switching
provider changes how much is found, not what is allowed through.
