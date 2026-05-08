import { defineConfig } from '@playwright/test';
import dotenv from 'dotenv';
import path from 'path';

dotenv.config({ path: path.resolve(__dirname, '.env') });

// Configure Passmark at module level — must happen before any test file imports
try {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { configure } = require('passmark');
  configure({
    ai: { gateway: 'openrouter' },
  });
} catch {
  // passmark not yet installed — npm install will fix this
}

export default defineConfig({
  testDir: './tests',
  timeout: 180_000, // 3 min per test — AI steps can be slow on first run
  retries: 0,
  workers: 1, // run tests serially — avoids OpenRouter rate limits from parallel AI calls
  reporter: [
    ['./scripts/pretty-reporter.ts'],
    ['json', { outputFile: 'results/playwright-report.json' }],
    ['html', { outputFolder: 'results/html-report', open: 'never' }],
  ],
  use: {
    trace: 'on',
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
  },
  projects: [
    {
      name: 'hashnode',
      testDir: './tests/hashnode',
      use: {
        baseURL: 'https://hashnode.com',
        // Use real Chrome so cf_clearance cookie + TLS fingerprint match what was captured
        channel: 'chrome',
        // Load saved Google session (captured with: npm run auth:hashnode)
        storageState: process.env.HASHNODE_STORAGE_STATE ?? '.auth/hashnode.json',
      },
    },
    {
      name: 'forem',
      testDir: './tests/forem',
      retries: 1,
      use: { baseURL: process.env.FOREM_BASE_URL ?? 'http://localhost:2368' },
    },
  ],
});
