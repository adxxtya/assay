import { defineConfig } from '@playwright/test';

// Set to run two halves side by side, each with its own server: --shard=1/2 and --shard=2/2.
const port = Number(process.env.E2E_PORT ?? 4173);

/** Runs against the production build served by the real API with an empty database. */
export default defineConfig({
  testDir: 'e2e',
  // Lets --shard split one file.
  fullyParallel: true,
  // One server and one database, so tests take turns.
  workers: 1,
  use: {
    baseURL: `http://127.0.0.1:${port}`,
    permissions: ['clipboard-read', 'clipboard-write'],
    viewport: { width: 1440, height: 900 },
    trace: 'retain-on-failure',
    // Set to "chrome" or "msedge" to use an installed browser instead of downloading one.
    channel: process.env.PLAYWRIGHT_CHANNEL,
  },
  webServer: {
    command: 'pnpm start',
    cwd: '..',
    url: `http://127.0.0.1:${port}/api/health`,
    env: {
      API_PORT: String(port),
      DATABASE_PATH: ':memory:',
      LLM_PROVIDER: 'mock',
      RATE_LIMIT_PER_MINUTE: '1000',
    },
  },
});
