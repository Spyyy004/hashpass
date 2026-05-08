import { test as base, type Page } from '@playwright/test';
import { configure } from 'passmark';
import dotenv from 'dotenv';
import path from 'path';

// Load .env in workers — dotenv in playwright.config.ts only runs in the main process
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

// Configure Passmark in every worker that loads this file.
// Override all models to claude-haiku-4.5 — gemini-3-flash-preview and
// gemini-3.1-pro-preview on OpenRouter are unreliable and extremely slow.
configure({
  ai: {
    gateway: 'openrouter',
    models: {
      stepExecution: 'anthropic/claude-haiku-4.5',
      userFlowLow: 'anthropic/claude-haiku-4.5',
      userFlowHigh: 'anthropic/claude-haiku-4.5',
      assertionPrimary: 'anthropic/claude-haiku-4.5',
      assertionSecondary: 'anthropic/claude-haiku-4.5',
      assertionArbiter: 'anthropic/claude-haiku-4.5',
      utility: 'anthropic/claude-haiku-4.5',
    },
  },
});

export const test = base.extend<{ page: Page }>({
  page: async ({ page }, use) => {
    const encoded = process.env.PASSMARK_MUTATION_SCRIPT_B64;
    if (encoded) {
      const script = Buffer.from(encoded, 'base64').toString('utf-8');
      await page.addInitScript({ content: script });
    }
    await use(page);
  },
});

export { expect } from '@playwright/test';
