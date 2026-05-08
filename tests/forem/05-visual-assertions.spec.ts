import { test, expect } from './fixtures';
import { runSteps } from 'passmark';
import { readSharedState } from '../../shared/state-manager';

// Derive assertion type directly from runSteps params — AssertionOptions is not public
type Assertion = NonNullable<Parameters<typeof runSteps>[0]['assertions']>[number];

const BASE_URL = process.env.FOREM_BASE_URL ?? 'http://localhost:2368';

test('Forem Journey 5 — Visual and consensus assertions on published post', async ({ page }) => {
  test.setTimeout(180_000);

  const _state = readSharedState();
  // Navigate to the public blog — click into the first post from Journey 2
  const targetUrl = BASE_URL;

  const assertions: Assertion[] = [
    {
      assertion:
        'The article contains at least one code block with visible syntax highlighting — the code uses multiple distinct colors, not a single monochrome block',
      effort: 'high',
    },
    {
      assertion:
        'Any feature or cover image in the article is fully loaded and rendered correctly — it is NOT a broken image icon, placeholder box, or empty space',
      effort: 'high',
    },
    {
      assertion:
        'The page has a clear heading structure: an article title (H1 equivalent) is visible, followed by section headings or subheadings',
      effort: 'high',
    },
    {
      assertion:
        'A share button, copy link option, or social sharing area is visible somewhere on the article page',
      effort: 'high',
    },
    {
      assertion:
        'The article body contains coherent, readable prose — it is NOT lorem ipsum placeholder text, random characters, or machine-generated nonsense',
      effort: 'high',
    },
  ];

  await runSteps({
    page,
    test,
    expect,
    userFlow: 'forem-visual-assertions',
    steps: [
      { description: `Navigate to ${targetUrl}` },
      {
        description:
          'Click on the first or most recently published post to open its full article page',
      },
      {
        description:
          'Wait for the full article to render including any images, code blocks, and headings',
      },
    ],
    assertions,
  });
});
