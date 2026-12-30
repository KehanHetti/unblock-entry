import { defineConfig } from '@playwright/test';

const database = process.env.E2E_DATABASE_URL ?? 'postgres://unblock:unblock@localhost:5432/unblock_e2e';
export default defineConfig({
  testDir: 'e2e', workers: 1, timeout: 120_000,
  use: { baseURL: 'http://localhost:3100', viewport: { width: 1440, height: 900 } },
  webServer: [
    { command: 'node e2e/fake-groq.mjs', port: 4010, reuseExistingServer: false },
    { command: 'npm run db:migrate && npm run build && npx next start -p 3100', port: 3100, timeout: 240_000, reuseExistingServer: false,
      env: { DATABASE_URL: database, GROQ_API_KEY: 'test-double', GROQ_BASE_URL: 'http://localhost:4010', GROQ_MODEL: 'test-double' } },
  ],
});
