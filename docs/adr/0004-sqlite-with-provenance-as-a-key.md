# 4. SQLite, with provenance as a foreign key

**Decision.** The database is the SQLite that ships inside Node. A fact has foreign keys to the lines it came
from; a finding has foreign keys to facts.

**Why not Postgres.** It would be the choice for a shared deployment, and [PRODUCTION.md](../../PRODUCTION.md)
says so. Here it would put a server or a container between a reviewer and a running app, and the design uses
nothing that SQLite lacks.

**Consequences.** One process, one writer. SQL is written by hand in two files, always with bound parameters.
There are no migrations yet: the schema is applied when the file is created.
