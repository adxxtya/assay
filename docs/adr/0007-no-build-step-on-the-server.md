# 7. No build step on the server, no component library on the client

**Decision.** Node runs the server's TypeScript directly. The client is React with plain CSS.

**Consequences.** Stack traces point at the real lines, and there is no compiled output to go stale. It needs
Node 22.18, and only TypeScript that can be erased: no enums or parameter properties, which the compiler
settings enforce. The interface has a table, a form, a list and a dialog, and the browser already provides
each of them.
