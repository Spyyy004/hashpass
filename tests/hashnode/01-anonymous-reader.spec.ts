import { test, expect } from './fixtures';
import { runSteps } from 'passmark';

test('Journey 1 — Anonymous reader explores Hashnode', async ({ page }) => {
  test.setTimeout(180_000);

  await runSteps({
    page,
    test,
    expect,
    userFlow: 'hashnode-anonymous-reader',
    steps: [
      { description: 'Navigate to https://hashnode.com' },
      { description: 'Scroll down the homepage feed to load more article cards' },
      { description: 'Navigate to https://hashnode.com/n/programming to view a tag feed' },
    ],
    assertions: [
      { assertion: 'The Hashnode homepage or tag feed loaded and shows at least one article card with a title and author name' },
      { assertion: 'The #programming tag page is visible and shows at least one article or post' },
    ],
  });
});
