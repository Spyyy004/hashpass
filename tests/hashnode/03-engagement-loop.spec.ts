import { test, expect } from './fixtures';

// Journey 3 on Hashnode is intentionally skipped because:
// 1. Journey 2 leaves the post as a draft (not published), so there is no live
//    public post to engage with from a second account.
// 2. Publishing to production Hashnode during tests is explicitly out of scope (PRD §11.1).
//
// The full engagement loop runs against the Ghost (Forem) instance — see tests/forem/03-engagement-loop.spec.ts.

test('Journey 3 — Engagement loop (skipped on Hashnode, runs on Forem)', async () => {
  test.skip(
    true,
    [
      'Engagement loop is intentionally skipped on Hashnode.',
      'Journey 2 saves as draft (not published) to avoid spamming production.',
      'Run `npm run test:forem` to exercise the full engagement loop against Ghost.',
      !process.env.HASHNODE_EMAIL_2 ? 'HASHNODE_EMAIL_2 is also not set.' : '',
    ]
      .filter(Boolean)
      .join(' ')
  );
});
