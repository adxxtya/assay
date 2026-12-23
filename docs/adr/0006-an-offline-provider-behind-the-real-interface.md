# 6. An offline provider behind the real interface

**Decision.** The default provider reads documents with rules and needs no key or network. It returns text in
the same JSON shape a hosted model would, and goes through the same parsing, checks and grounding. The OpenAI
and Claude providers implement the same three methods.

**Consequences.** The app runs anywhere, costs nothing to try and gives the same result every time, which is
also what makes the tests reliable. The rules read labelled fields, table rows and a few sentence patterns;
they do not understand prose, and the interface says plainly that rules wrote the interpretation. Switching
provider changes how much is found, not what is allowed through.

**Seen since.** Run live on the first sample set, `gpt-6.1-terra` and `gpt-6.2-sol` found the same five conflicts as
the rules. The smallest model, `gpt-6-luna`, joined two parts of a table row into quotes that are not in the file.
The checks rejected all six of them, and the report said less but nothing false. The middle model is the default.
