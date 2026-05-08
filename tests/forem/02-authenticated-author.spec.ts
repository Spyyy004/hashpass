import { test, expect } from './fixtures';
import { runSteps } from 'passmark';
import { writeSharedState } from '../../shared/state-manager';

const BASE_URL = process.env.FOREM_BASE_URL ?? 'http://localhost:2368';

test('Forem Journey 2 — Authenticated author publishes a post', async ({ page }) => {
  test.setTimeout(180_000);

  if (!process.env.FOREM_EMAIL || !process.env.FOREM_PASSWORD) {
    test.skip(true, 'FOREM_EMAIL and FOREM_PASSWORD must be set in .env');
  }

  await runSteps({
    page,
    test,
    expect,
    userFlow: 'forem-authenticated-author',
    steps: [
      { description: `Navigate to ${BASE_URL}/ghost` },
      {
        description: 'Enter the email address in the Ghost sign-in form',
        data: { value: process.env.FOREM_EMAIL! },
      },
      {
        description: 'Enter the password',
        data: { value: process.env.FOREM_PASSWORD! },
      },
      { description: 'Click Sign In to log in to Ghost admin' },
      { description: 'Click the New post button or Posts > New post to open the editor' },
      {
        description: 'Enter the post title: Passmark Test Post {{run.shortid}}',
      },
      {
        description:
          'Enter a post body of at least 200 words. Include a code block with a JavaScript function, and several paragraphs explaining what Passmark does and why regression testing matters',
      },
      {
        description: 'Add the tag "BreakingAppsHackathon" to the post using the Tags field in the post settings',
      },
      { description: 'Click the Publish button, then confirm publication in the dialog that appears' },
    ],
    assertions: [
      { assertion: 'After signing in, the Ghost admin dashboard is visible with the post list or editor' },
      { assertion: 'A Published confirmation, success notification, or green status indicator is visible after clicking Publish' },
      { assertion: 'The post appears in the Posts list with a Published badge or status label' },
    ],
  });

  // Store published post URL for the engagement loop (Journey 3)
  writeSharedState({
    foremPostTitle: `Passmark Test Post`,
    foremPostUrl: page.url(),
  });
});
