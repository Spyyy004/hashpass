import { test, expect } from './fixtures';
import { runSteps } from 'passmark';

test('Journey 5 — Visual and consensus assertions', async ({ page }) => {
  test.setTimeout(180_000);

  await runSteps({
    page,
    test,
    expect,
    userFlow: 'hashnode-visual-assertions',
    steps: [
      { description: 'Navigate to https://hashnode.com' },
      { description: 'Find an article in the feed that looks like a technical post — it should have a cover image and appear to be a longer read' },
      { description: 'Click that article to open its full page' },
      { description: 'Scroll down through the article body to reveal the content, code blocks, and subheadings' },
    ],
    assertions: [
      {
        assertion:
          'The article contains at least one code block — a <pre>, <code>, or syntax-highlighted element with programming code is present in the article body (check the DOM/accessibility tree if not visible in the current screenshot)',
      },
      {
        assertion:
          'A cover or feature image was present at the top of the article, OR the article title and author byline are clearly visible — the page is a real article, not a 404 or blank page',
      },
      {
        assertion:
          'The article has a heading structure — an article title is visible, and the body contains section headings or structured paragraphs',
      },
      {
        assertion:
          'The article page includes author information — the author\'s name, avatar, or a "Follow" button is visible, OR article tags or reactions are shown somewhere on the page',
      },
      {
        assertion:
          'The article body contains coherent, readable prose written in English — it is NOT lorem ipsum, placeholder text, or gibberish',
      },
    ],
  });
});
