import { test, expect } from './fixtures';
import { runSteps } from 'passmark';

test('Journey 4 — Meta hackathon: the test watches itself', async ({ page }) => {
  test.setTimeout(90_000);

  await runSteps({
    page,
    test,
    expect,
    userFlow: 'hashnode-meta-hackathon',
    steps: [
      { description: 'Navigate to https://hashnode.com/n/breakingappshackathon' },
      { description: 'Scroll through the articles listed on the tag page' },
    ],
    assertions: [
      { assertion: 'The page has loaded and shows at least one article or post' },
      { assertion: 'The page is related to a hackathon, tag, or programming topic — it is not a 404 error page' },
    ],
  });
});
