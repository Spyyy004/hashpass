import { test, expect } from './fixtures';
import { runSteps } from 'passmark';

const BASE_URL = process.env.FOREM_BASE_URL ?? 'http://localhost:2368';

test('Forem Journey 1 — Anonymous reader explores the blog', async ({ page }) => {
  test.setTimeout(120_000);

  await runSteps({
    page,
    test,
    expect,
    userFlow: 'forem-anonymous-reader',
    steps: [
      { description: `Navigate to ${BASE_URL}` },
      { description: 'Identify the list of blog posts on the homepage' },
      { description: 'Click on the first post card to open the full article' },
      { description: 'Scroll to the bottom of the article' },
      { description: "Click the author name or avatar to navigate to the author's profile or tag page" },
      { description: `Navigate to ${BASE_URL}/tag/breakingappshackathon or the tags listing page` },
      { description: 'Look for and click on any subscribe, bookmark, or save button in the post or header area' },
    ],
    assertions: [
      { assertion: 'The blog homepage shows at least one post card with a title and some descriptive text' },
      { assertion: 'The opened article displays a title and body text content' },
      { assertion: 'After clicking the subscribe or bookmark button, either a login prompt, a member gate, or a signup form becomes visible — the action requires authentication' },
    ],
  });
});
