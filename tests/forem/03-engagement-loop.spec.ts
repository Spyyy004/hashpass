import { test, expect } from './fixtures';
import { runSteps } from 'passmark';
import { readSharedState } from '../../shared/state-manager';

const BASE_URL = process.env.FOREM_BASE_URL ?? 'http://localhost:2368';

test('Forem Journey 3 — Engagement loop (react, comment, bookmark)', async ({ page, browser }) => {
  test.setTimeout(240_000);

  // Require second account credentials
  if (!process.env.FOREM_EMAIL_2 || !process.env.FOREM_PASSWORD_2) {
    test.skip(
      true,
      'Skipping engagement loop: FOREM_EMAIL_2 and FOREM_PASSWORD_2 must be set. ' +
        'Create a second Ghost member account and add credentials to .env'
    );
  }

  const state = readSharedState();
  if (!state.foremPostUrl && !state.foremPostTitle) {
    test.skip(
      true,
      'Skipping engagement loop: no published post found in shared state. Run test:forem Journey 2 first.'
    );
  }

  // ── Step 1: Get the published post URL from Journey 2 output ─────────────
  // Journey 2 stores the Ghost admin URL; derive the public post URL
  const postSearchTitle = state.foremPostTitle ?? 'Passmark Test Post';

  // ── Step 2: Find and engage with the post as the second account ──────────
  // Use a new browser context to simulate a different user session
  const secondContext = await browser.newContext();
  const secondPage = await secondContext.newPage();

  // Inject mutation script into second page too (if regression run)
  const encoded = process.env.PASSMARK_MUTATION_SCRIPT_B64;
  if (encoded) {
    const script = Buffer.from(encoded, 'base64').toString('utf-8');
    await secondPage.addInitScript({ content: script });
  }

  try {
    await runSteps({
      page: secondPage,
      test,
      expect,
      userFlow: 'forem-engagement-loop',
      steps: [
        { description: `Navigate to ${BASE_URL}/ghost and sign in with email: ${process.env.FOREM_EMAIL_2}` },
        {
          description: 'Enter the password for the second account',
          data: { value: process.env.FOREM_PASSWORD_2! },
        },
        { description: 'Click Sign In' },
        { description: `Navigate to the public blog at ${BASE_URL}` },
        { description: `Search for or scroll to find a post with the title beginning with "${postSearchTitle}"` },
        { description: 'Open the post to view its full content' },
        { description: 'Click the like, heart, or reaction button on the post' },
        {
          description: 'Add a comment to the post: "Great post! — automated comment {{run.shortid}}"',
        },
        { description: 'Submit the comment by clicking the Post comment or Reply button' },
        { description: 'Click the bookmark or save button to bookmark the post' },
      ],
      assertions: [
        { assertion: 'The post with a Passmark Test title is found and its full content is visible' },
        { assertion: 'A comment containing the text "automated comment" is visible in the comments section' },
        { assertion: 'The bookmark or save button shows an active, filled, or highlighted state after clicking — indicating the post is bookmarked' },
      ],
    });
  } finally {
    await secondContext.close();
  }
});
