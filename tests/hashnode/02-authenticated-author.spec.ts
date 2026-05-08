import { test, expect } from './fixtures';
import { runSteps } from 'passmark';
import { writeSharedState } from '../../shared/state-manager';

test('Journey 2 — Authenticated author creates a draft post', async ({ page }) => {
  test.setTimeout(300_000);

  const fs = await import('fs');
  const authFile = process.env.HASHNODE_STORAGE_STATE ?? '.auth/hashnode.json';
  if (!fs.existsSync(authFile)) {
    test.skip(
      true,
      `Auth session not found at ${authFile}. Run: npm run auth:hashnode`
    );
  }

  await runSteps({
    page,
    test,
    expect,
    userFlow: 'hashnode-authenticated-author',
    steps: [
      { description: 'Navigate to https://hashnode.com' },
      { description: 'Navigate to https://hashnode.com/draft/new to open the new post editor' },
      {
        description:
          'Click in the title input field (placeholder: "Article Title...") and type: Passmark Test Post {{run.shortid}}',
      },
      {
        description:
          'Click in the post body / content area below the title and type: "Passmark is an AI framework for regression testing web applications."',
      },
    ],
    assertions: [
      {
        assertion:
          'The Hashnode page shows signs of being logged in — a user avatar, blog name, Write button, Drafts link, or Publish button is visible',
      },
      {
        assertion:
          'The Hashnode post editor is visible — a title input and a content/body area are present, and the toolbar shows a Publish button and word count',
      },
    ],
  });

  writeSharedState({
    postTitle: 'Passmark Test Post',
    postUrl: page.url(),
  });
});
