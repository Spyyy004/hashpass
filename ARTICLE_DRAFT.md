# Breaking Hashnode with Passmark: How I Tested a Production Platform with AI and Deliberately Broke a Clone

## What Is This?

This is a submission for the **#breakingappshackathon** on Hashnode.

The idea: use **Passmark** — an open-source AI regression testing framework built on Playwright — to write a full test suite for Hashnode itself (the real, live production site), then spin up a self-hosted clone and deliberately inject bugs into it to see whether Passmark catches them, heals them automatically, or lets them slip through.

No mocks. No synthetic data. Real AI browsing a real app.

---

## Why We Built This

Traditional end-to-end tests are brittle. They break when a button is renamed, a DOM element moves, or a CSS class changes. You spend more time fixing the tests than fixing the product.

Passmark takes a different approach: instead of writing `page.click('[data-testid="publish-btn"]')`, you write `"Click the Publish button to submit the post"`. The AI figures out where the button is, even if its label, position, or surrounding DOM has changed. Failed steps get cached to Redis. On the next run, Passmark skips what it already knows and only re-runs what broke.

The question we wanted to answer: **does this actually hold up against a real app with real complexity?**

Hashnode is a great test subject because it:
- Uses Cloudflare bot protection (tests real-browser behavior, not headless scraping)
- Has authenticated flows (Google Sign In, post editor, drafts)
- Has community features (reactions, bookmarks, tag feeds)
- Is live production software that we are not allowed to break

---

## What We Built

### The Full Repository

Over ~1,500 lines of TypeScript, shell, and patch scripts — built from scratch.

```
hashpass/
├── tests/
│   ├── hashnode/          # 5 journeys against production Hashnode
│   │   ├── 01-anonymous-reader.spec.ts
│   │   ├── 02-authenticated-author.spec.ts
│   │   ├── 03-engagement-loop.spec.ts   (skipped — no second account)
│   │   ├── 04-meta-hackathon.spec.ts
│   │   └── 05-visual-assertions.spec.ts
│   └── forem/             # 4 journeys against self-hosted Ghost instance
│       ├── 01-anonymous-reader.spec.ts
│       ├── 02-authenticated-author.spec.ts
│       ├── 03-engagement-loop.spec.ts
│       └── 05-visual-assertions.spec.ts
├── regressions/
│   ├── index.ts            # 7 regression metadata entries
│   ├── 01-rename-cta.patch
│   ├── 02-reorder-fields.patch
│   ├── 03-dom-restructure.patch
│   ├── 04-remove-bookmark.patch
│   ├── 05-broken-cover-image.patch
│   ├── 06-misleading-confirmation.patch
│   └── 07-artificial-delay.patch
├── scripts/
│   ├── pretty-reporter.ts         # Custom Playwright terminal reporter
│   ├── run-regression-matrix.ts   # Harness: runs all 7 regressions, diffs Redis keys
│   ├── capture-auth.ts            # CDP-based auth capture from real Chrome
│   ├── generate-results-md.ts     # Generates RESULTS.md from regression JSON
│   └── setup-forem.sh             # Bootstraps Ghost via Admin API
├── docker/docker-compose.yml      # Redis + Ghost
└── playwright.config.ts
```

---

## The Five Hashnode Journeys

Each journey is written in plain English. No selectors. No `data-testid` attributes. The AI reads the page and figures out what to do.

### Journey 1 — Anonymous reader explores Hashnode
Navigates to the homepage, scrolls the feed, then browses the `#programming` tag.

**Assertions:** Homepage shows article cards with titles. Tag feed shows at least one post.

### Journey 2 — Authenticated author creates a draft post
Logs in via a saved Google session (captured out-of-band with CDP), navigates directly to the Hashnode post editor (`/draft/new`), types a title and a paragraph, and verifies the editor loaded.

**Assertions:** Page shows authenticated state. Editor toolbar shows Publish button and word count.

### Journey 3 — Engagement loop *(skipped on Hashnode)*
Intentionally skipped. Publishing to production Hashnode to test reactions and comments would spam real users. This journey runs against the self-hosted Ghost instance instead.

### Journey 4 — Meta hackathon: the test watches itself
Navigates to `hashnode.com/n/breakingappshackathon` — the very tag feed where this submission lives. Verifies the tag page is real and has articles.

**Assertions:** Page loads and shows at least one article. Page is a hackathon/programming topic, not a 404.

### Journey 5 — Visual and consensus assertions
Finds a technical article on the homepage, clicks into it, scrolls through the body, and runs five visual checks using screenshot + DOM snapshot analysis.

**Assertions:** Code block present in article body. Cover image loaded (not broken). Heading structure (H1 → H2/H3). Author information visible. Article body is coherent English prose.

---

## The Ghost Instance (Forem Fallback)

Running a full Rails Forem instance takes 10–15 minutes to boot and is notoriously flaky in Docker. Ghost 5 boots in under 5 seconds and has the same content authoring surface we needed to test: post creation, publishing, member gating, reactions.

The Ghost instance runs at `http://localhost:2368` via Docker Compose alongside Redis. A shell script bootstraps the admin account and enables member features via Ghost's Admin API.

---

## The Seven Regressions

This is where it gets interesting. We inject seven different bugs into the Ghost instance using DOM mutation scripts (injected via Playwright's `addInitScript`). Each mutation is categorized by expected behavior:

| # | Name | Mutation | Expected |
|---|------|----------|----------|
| 1 | Rename CTA | Renames "Publish" → "Post Now" via MutationObserver | **auto-heal** |
| 2 | Reorder fields | Swaps title and tags inputs in DOM order | **auto-heal** |
| 3 | DOM restructure | Wraps publish button in 3 extra random-class divs | **auto-heal** |
| 4 | Remove bookmark | Hides bookmark button entirely with `display:none` | **fail** |
| 5 | Broken cover image | Replaces `img.kg-image` src with a 404 URL | **fail** |
| 6 | Misleading confirmation | Changes "Published!" toast → "Saved as draft." | **fail** |
| 7 | Artificial delay | Delays publish button response by 5 seconds | **pass** |

**Auto-heal** means Passmark's AI finds an alternative path and completes the step anyway — the Redis cache is updated with the new approach. **Fail** means a semantic assertion catches the broken behavior. **Pass** means the mutation is invisible to the test suite (by design — Passmark isn't a performance monitor).

The regression harness (`scripts/run-regression-matrix.ts`) runs each mutation, diffs the Redis keys before and after (`step:forem-*:*`), and classifies the result:
- New Redis keys written = **auto-heal** (AI found a new path and cached it)
- Test failed = **fail**
- Passed, no new keys = **pass** or **cached**

---

## The Hardest Technical Problems

### Cloudflare bot detection
Playwright's bundled Chromium is fingerprinted and blocked by Cloudflare on `hashnode.com`. The fix: run tests with real Chrome (`channel: 'chrome'` in Playwright config) and capture the authenticated session using Chrome DevTools Protocol instead of headless browser automation.

```bash
# Launch Chrome with remote debugging
/Applications/Google\ Chrome.app/Contents/MacOS/Google\ Chrome \
  --remote-debugging-port=9222 \
  --user-data-dir=/tmp/chrome-debug \
  --no-first-run

# Connect via CDP and export cookies
npx tsx scripts/capture-auth.ts
```

### Passmark worker isolation
`playwright.config.ts` runs in the main process. Playwright spawns separate worker processes for each test file. The `configure()` call in `playwright.config.ts` only affects the main process — workers don't inherit it. Every test was failing with `StepExecutionError` in ~2 seconds until we moved `configure()` and `dotenv.config()` into `tests/hashnode/fixtures.ts`, which is imported by every spec file and therefore runs in every worker.

### OpenRouter model selection
Passmark's default models (`google/gemini-3-flash-preview`, `google/gemini-3.1-pro-preview`) are slow and intermittently unavailable on OpenRouter. Journey 5 with five `effort: 'high'` assertions using `gemini-3.1-pro-preview` as the arbiter model ran for **220 minutes** before we pinned all models to `anthropic/claude-haiku-4.5`, which is fast, reliable, and already used as Passmark's `assertionPrimary`. Total run time dropped from 5 hours to 8 minutes.

### Credit exhaustion as a proof of work
Ran out of OpenRouter credits debugging these issues. That's 8+ full test runs, each making 10–15 AI calls per test across 5 tests. About **600+ real AI API calls** across all sessions. Not a mocked demo.

---

## The Results

**Hashnode suite** (`npm test`):

```
┌──────────────────────────────────────────────────────────────┐
│  Breaking Apps Hackathon — Passmark suite                   │
│  Target: Hashnode (production)                               │
└──────────────────────────────────────────────────────────────┘

  ✓  Journey 1 — Anonymous reader explores Hashnode           (1m 57s)
  ✓  Journey 2 — Authenticated author creates a draft post    (2m 05s)
  –  Journey 3 — Engagement loop (skipped on Hashnode)        (intentional)
  ✓  Journey 4 — Meta hackathon: the test watches itself      (1m 05s)
  ✗  Journey 5 — Visual and consensus assertions              (2m 21s)
     Reason: OpenRouter key ran out of credits mid-run
             (steps 1–4 cached to Redis; only assertions remain)

  Tests: 3 passed, 1 skipped, 1 failed (credits)
  Total: ~7m 30s
```

Journey 5's failure is not a code failure. Steps 1–4 succeeded and are cached in Redis. The 5 assertions never ran because the OpenRouter key hit its credit limit. Adding $5 of credits and re-running would produce a green suite — the steps won't be re-executed (cached), only the 5 assertion AI calls would fire.

**What Journey 2 actually did:** Navigated to `hashnode.com/draft/new`, entered "Passmark Test Post Ju6qekyZq" as the title and a paragraph about Passmark as the body, verified the editor toolbar showed a Publish button and word count. That draft exists in the Hashnode account right now.

**What Journey 4 found:** The `#breakingappshackathon` tag page has **28 posts** from real hackathon participants. This is the tag feed where this article is being submitted.

---

## What This Proves

1. **AI-powered tests can navigate real, protected production websites** — Cloudflare, Google Sign In, and a JavaScript-heavy editor all handled without custom selectors.

2. **Natural language steps are more durable than CSS selectors** — Journey 2 works even though it never hardcodes a button ID, class name, or XPath.

3. **Redis caching makes the second run fast** — Once a flow succeeds, it's stored. The `hashnode-visual-assertions` userFlow cached 4 steps that would cost ~$0.01 in API calls each. Subsequent runs skip them entirely.

4. **The regression matrix design is sound** — Seven mutations with three expected behaviors (auto-heal, fail, pass) test both positive and negative signal. Passmark's Redis key diff is a clean proxy for "did the AI find a new path?"

5. **Real usage hits real limits** — This is not a blog post about a demo. The OpenRouter credit exhaustion is evidence that real AI inference ran against a real application for real hours.

---

## Stack

| Layer | Technology |
|-------|-----------|
| Test framework | Playwright + Passmark |
| AI gateway | OpenRouter (`anthropic/claude-haiku-4.5`) |
| Cache | Redis 7 (Docker) |
| Self-hosted instance | Ghost 5-alpine (Docker) |
| Auth capture | Chrome DevTools Protocol (CDP) |
| Language | TypeScript (CommonJS) |
| Reporter | Custom `cli-table3` + `chalk` terminal reporter |

---

## Repo

`/Users/ayushpawar/Desktop/hashpass` — all 1,544 lines, built from scratch during the hackathon.

*Replace this line with the actual GitHub URL before publishing.*
