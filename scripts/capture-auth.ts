/**
 * capture-auth.ts
 *
 * Connects to a Chrome you opened YOURSELF (no automation fingerprint).
 * Cloudflare never sees a bot because the browser wasn't launched by Playwright.
 *
 * Steps:
 *   1. Quit Chrome completely
 *   2. In a NEW terminal tab, run:
 *        /Applications/Google\ Chrome.app/Contents/MacOS/Google\ Chrome --remote-debugging-port=9222 --no-first-run
 *   3. In that Chrome, go to hashnode.com and log in with Google
 *   4. Come back to THIS terminal and run:  npm run auth:hashnode
 */
import { chromium } from '@playwright/test';
import path from 'path';
import fs from 'fs';
import dotenv from 'dotenv';

dotenv.config({ path: path.resolve(__dirname, '..', '.env') });

const AUTH_DIR = path.join(process.cwd(), '.auth');
const HASHNODE_STATE = path.join(AUTH_DIR, 'hashnode.json');

async function main(): Promise<void> {
  fs.mkdirSync(AUTH_DIR, { recursive: true });

  console.log('');
  console.log('┌──────────────────────────────────────────────────────────────┐');
  console.log('│  Hashnode auth capture — connecting to your Chrome           │');
  console.log('└──────────────────────────────────────────────────────────────┘');
  console.log('');
  console.log('Connecting to Chrome on port 9222...');
  console.log('(If this fails, follow the steps in the script comment above)');
  console.log('');

  let browser;
  try {
    browser = await chromium.connectOverCDP('http://localhost:9222');
  } catch {
    console.error('✗  Could not connect to Chrome on port 9222.');
    console.error('');
    console.error('  Start Chrome with debugging enabled first:');
    console.error('');
    console.error('  ! /Applications/Google\\ Chrome.app/Contents/MacOS/Google\\ Chrome --remote-debugging-port=9222 --no-first-run');
    console.error('');
    console.error('  Then log in to hashnode.com, and run this script again.');
    process.exit(1);
  }

  // Find the Hashnode tab (or any tab if user is already there)
  const contexts = browser.contexts();
  let hashnodePage = null;

  for (const ctx of contexts) {
    for (const p of ctx.pages()) {
      const url = p.url();
      if (url.includes('hashnode.com')) {
        hashnodePage = { page: p, context: ctx };
        break;
      }
    }
    if (hashnodePage) break;
  }

  if (!hashnodePage) {
    console.error('✗  No hashnode.com tab found in Chrome.');
    console.error('   Open hashnode.com, log in with Google, then run this script again.');
    await browser.close();
    process.exit(1);
  }

  const { page, context } = hashnodePage;
  const url = page.url();
  console.log(`✓  Found Hashnode tab: ${url}`);

  // Check if logged in
  if (url.includes('signin') || url.includes('@signin')) {
    console.error('✗  You are on the sign-in page — complete the Google login first.');
    await browser.close();
    process.exit(1);
  }

  await context.storageState({ path: HASHNODE_STATE });
  console.log(`✓  Session saved to ${HASHNODE_STATE}`);
  console.log('');
  console.log('You can now run: npm test');
  console.log('(Keep that Chrome window open until the tests finish, or close it — the session is saved)');

  await browser.close();
}

main().catch((err: unknown) => {
  console.error('Error:', err);
  process.exit(1);
});
