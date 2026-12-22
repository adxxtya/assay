# 9. Progress is reported, not simulated

**Decision.** The analysis endpoint replies with one line of JSON as each stage starts or finishes, then the
result on the last line. The interface shows only what has arrived.

**Consequences.** Offline, the stages go by too fast to read, which is accurate. Stopping closes the
connection and the server abandons the work. An analysis is tied to its connection, so a dropped one has to be
run again; long jobs would need a queue.
