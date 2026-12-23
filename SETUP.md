# Setup

You need **Node 22.18 or newer** and **pnpm** (`corepack enable`, or `npm i -g pnpm`). There is no database
to install, no Docker, and no API key.

```bash
pnpm install
pnpm dev
```

Open <http://localhost:5173> and choose a sample set.

The database is a file, `data/assay.db`, created with its schema the first time the server starts.
Seed data is the sample sets, which are loaded from the interface through the same checks as an upload.

## Commands

| Command                        | What it does                                                     |
| ------------------------------ | ---------------------------------------------------------------- |
| `pnpm dev`                     | API on 4000 and the interface on 5173, both reloading            |
| `pnpm build && pnpm start`     | The built interface served by the API on <http://localhost:4000> |
| `pnpm test`                    | Server tests                                                     |
| `pnpm test:e2e`                | Browser tests against the built app                              |
| `pnpm typecheck` / `pnpm lint` | TypeScript and Biome                                             |
| `pnpm db:reset`                | Deletes the database                                             |
| `pnpm samples`                 | Rebuilds the sample documents                                    |

The browser tests need a browser. Either download one with
`pnpm --filter @assay/client exec playwright install chromium`, or use one you have by setting
`PLAYWRIGHT_CHANNEL=chrome` (or `msedge`).

## Using an AI model instead of the offline rules

Copy `.env.example` to `.env` and set:

```bash
LLM_PROVIDER=openai
OPENAI_API_KEY=...
```

Restart the app. Document text is then sent to OpenAI, and the side bar says so and names the model. The default,
`gpt-6.1-terra`, takes 20 to 30 seconds and about 2 US cents for the four sample documents. Set `LLM_MODEL` for another.

`LLM_PROVIDER=anthropic` with `ANTHROPIC_API_KEY` uses Claude. That path has been tested against a stand-in
server, not the live API.

`.env` is ignored by Git. Keep the key there and nowhere else.

## If something goes wrong

| Symptom                         | Cause                                                                              |
| ------------------------------- | ---------------------------------------------------------------------------------- |
| `Unknown file extension ".ts"`  | Node is older than 22.18                                                           |
| `Could not listen on port 4000` | Something else is using it. Set `API_PORT` in `.env`                               |
| Port 5173 in use                | Stop the other process. The port is fixed because the API only accepts that origin |
| A scan takes a few seconds      | OCR runs locally. Its language data ships with the install, so it works offline    |
