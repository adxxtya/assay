# Taking this to production

What runs today is a single-user tool on one machine. This is what would change, in the order I would do it.

## Before anyone else can reach it

1. **Sign-in and ownership.** There are no accounts. Put it behind the organisation's identity provider, give
   every document and analysis an owner and a tenant, and enforce that in the database (Postgres row-level
   security) and not only in route code. Until then the API listens on the local machine only.
2. **Parsing out of process.** The parser threads share the server's process. Move them to a container with no
   network, a read-only filesystem and hard memory and CPU limits, fed by a queue. Scan uploads for malware
   first.
3. **Postgres.** The schema carries over almost as it is: the composite keys and cascades are standard SQL. Add
   migrations, backups, and encryption at rest.
4. **Secrets and transport.** The provider key moves from `.env` to a secret manager, with TLS in front and an
   egress rule that allows only the provider.

## Before relying on the results

5. **Measure extraction.** Build a labelled set of real, permitted documents and track two numbers per field:
   how much is found, and how much of what is shown is right. The checks hold the second up; only measurement
   shows the first. Every prompt or model change runs against it.
6. **Agree data retention with the provider** before a real document is sent. Requests to OpenAI already ask for
   nothing to be stored, but its own abuse monitoring is a matter for the contract.
7. **Human review.** Let a reviewer accept, correct or dismiss each finding, record who did, and feed the
   corrections into the labelled set.

## Before it is busy

8. **A job queue.** An analysis lives as long as its connection. Long ones should run as jobs that survive a
   refresh, with retries per document and results reused when the file, prompt and model are all unchanged.
9. **Cost limits.** Token use is already recorded per analysis. Add budgets per tenant and use batch pricing for
   work nobody is waiting for.
10. **Shared rate limits.** The limiter counts in memory, so it only works with one server.

## Running it

- **Watch** the share of claims rejected and findings dropped, by document type and model. A sudden rise is the
  earliest sign that a model or a document template has changed. Then failed documents, stage times and cost.
- **Log** ids and counts, never document text. Errors already carry a request id that matches the log.
- **Audit** who uploaded, read, exported and deleted what, in a table that cannot be edited.
- **Retention.** Deleting a document already removes its text and every analysis that quoted it. Add expiry by
  policy, and make sure backups follow it.
- **Release** through CI: lint, types, both test suites, a dependency audit, then a staged rollout with the
  labelled set as a gate.
