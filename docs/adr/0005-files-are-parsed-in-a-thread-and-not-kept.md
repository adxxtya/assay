# 5. Files are parsed in a killable thread and not kept

PDF and image parsers are the part of this app most exposed to a hostile file. A timer in the main thread
cannot interrupt a parser stuck in a loop.

**Decision.** Each file is parsed in a worker thread with a deadline, a heap limit and an empty environment,
at most two at a time. Terminating the thread ends the work. The uploaded bytes stay in memory and are
dropped afterwards; the extracted lines and a hash are stored.

**Consequences.** There is no upload folder to secure, serve by accident or clean up. The original cannot be
downloaded again, and the source view shows text, not the page as it was laid out. A thread is not a
sandbox: it shares the process, and the heap limit does not cover WebAssembly memory. In production it should
be a separate container.
