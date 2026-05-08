# PRD: Breaking Apps Hackathon Entry — "Breaking Hashnode with Passmark"

**Owner:** Iyush
**Deadline:** May 10, 2026, 11:59 PM PT (hard, set by hackathon)
**Repo name:** `breaking-apps-hashnode` (suggested)
**Stack:** Node.js 20+, TypeScript, Playwright 1.59+, Passmark, Redis (local Docker), OpenRouter API
**Targets under test:** Hashnode (production, public + authenticated flows) and a self-hosted Forem instance (regression lab)

---

## 1. Goal

Ship a hackathon entry that wins on all four judging axes: **test coverage, assertion quality, article quality, social reach**. The deliverable is a public GitHub repo with a Passmark test suite, a reproducible regression-matrix harness, and a Hashnode article tagged `#BreakingAppsHackathon`.

The narrative is: _"I tested Hashnode itself with Passmark, then cloned the suite to a self-hosted Forem to deliberately introduce regressions and measure whether Passmark catches what it should and heals what it should."_

Non-goals:

- No frontend, no web app, no UI work beyond the terminal output of the test runner.
- No managed Bug0 features. Open-source Passmark only.
- No CI deployment. Local reproducibility is enough; a single `npm run` command should reproduce everything.

---

## 2. Success criteria

The entry is "done" when all of the following are true:

1. `npm test` runs the full Hashnode suite green against live Hashnode with cached Playwright actions on the second run.
2. `npm run test:forem` runs the same logical suite green against a local Forem instance.
3. `npm run regressions` applies each regression patch in sequence, runs the Forem suite, and emits a single `results/regression-matrix.json` plus a pretty terminal table.
4. The terminal output during all of the above is genuinely good — colored, structured, summarized at the end. (See section 9.)
5. A `RESULTS.md` is generated programmatically from the JSON and is human-readable.
6. The README explains setup, running, and interpreting results clearly enough that a stranger can reproduce it in under 15 minutes.
7. The Hashnode article is published with the `#BreakingAppsHackathon` tag and links back to the repo.

---

## 3. Repo layout

```
breaking-apps-hashnode/
├── tests/
│   ├── hashnode/
│   │   ├── 01-anonymous-reader.spec.ts
│   │   ├── 02-authenticated-author.spec.ts
│   │   ├── 03-engagement-loop.spec.ts
│   │   ├── 04-meta-hackathon.spec.ts
│   │   └── 05-visual-assertions.spec.ts
│   └── forem/
│       ├── 01-anonymous-reader.spec.ts
│       ├── 02-authenticated-author.spec.ts
│       ├── 03-engagement-loop.spec.ts
│       └── 05-visual-assertions.spec.ts
├── regressions/
│   ├── 01-rename-cta.patch
│   ├── 02-reorder-fields.patch
│   ├── 03-dom-restructure.patch
│   ├── 04-remove-bookmark.patch
│   ├── 05-broken-cover-image.patch
│   ├── 06-misleading-confirmation.patch
│   └── 07-artificial-delay.patch
├── scripts/
│   ├── run-regression-matrix.ts       # main harness
│   ├── generate-results-md.ts         # JSON → RESULTS.md
│   ├── pretty-reporter.ts             # custom Playwright reporter for nice CLI output
│   └── setup-forem.sh                 # spins up Forem via docker-compose
├── results/
│   ├── regression-matrix.json         # generated
│   └── runs/                          # generated, per-run traces and screenshots
├── docker/
│   └── docker-compose.yml             # Redis + Forem
├── playwright.config.ts
├── package.json
├── tsconfig.json
├── .env.example
├── .gitignore
├── README.md
└── RESULTS.md                          # generated
```

---

## 4. Environment & setup

### 4.1 Prerequisites the README must list

- Node.js 20+
- Docker + Docker Compose (for Redis and Forem)
- A Hashnode account with a publishing-enabled blog (the dev should create one and store creds in `.env`)
- An OpenRouter API key (issued by the hackathon)

### 4.2 `.env.example`

```
# AI gateway
OPENROUTER_API_KEY=sk-or-...

# Redis (default points at the docker-compose service)
REDIS_URL=redis://localhost:6379

# Hashnode test account (DO NOT commit real values)
HASHNODE_EMAIL=
HASHNODE_PASSWORD=
HASHNODE_BLOG_URL=

# Second Hashnode account for engagement loop (Journey 3)
HASHNODE_EMAIL_2=
HASHNODE_PASSWORD_2=

# Forem instance (set by setup-forem.sh)
FOREM_BASE_URL=http://localhost:3000
FOREM_EMAIL=test@example.com
FOREM_PASSWORD=password123
```

### 4.3 `docker/docker-compose.yml`

Two services:

- `redis` — `redis:7-alpine`, port 6379, used by Passmark for action caching and cross-test state.
- `forem` — pulled from Forem's official self-host image, port 3000. If the official image is unstable, fall back to a minimal Ghost or a self-built Next.js blog (see fallback in section 11).

### 4.4 `playwright.config.ts`

Must include:

```ts
import { defineConfig } from "@playwright/test";
import { configure } from "passmark";
import dotenv from "dotenv";
import path from "path";

dotenv.config({ path: path.resolve(__dirname, ".env") });

configure({
  ai: { gateway: "openrouter" },
});

export default defineConfig({
  testDir: "./tests",
  timeout: 120_000,
  retries: 0,
  reporter: [
    ["./scripts/pretty-reporter.ts"],
    ["json", { outputFile: "results/playwright-report.json" }],
    ["html", { outputFolder: "results/html-report", open: "never" }],
  ],
  use: {
    trace: "on",
    screenshot: "only-on-failure",
    video: "retain-on-failure",
  },
  projects: [
    {
      name: "hashnode",
      testDir: "./tests/hashnode",
      use: { baseURL: "https://hashnode.com" },
    },
    {
      name: "forem",
      testDir: "./tests/forem",
      use: { baseURL: process.env.FOREM_BASE_URL },
    },
  ],
});
```

### 4.5 `package.json` scripts

```json
{
  "scripts": {
    "setup": "bash scripts/setup-forem.sh && docker compose -f docker/docker-compose.yml up -d",
    "test": "playwright test --project=hashnode",
    "test:forem": "playwright test --project=forem",
    "test:all": "playwright test",
    "regressions": "tsx scripts/run-regression-matrix.ts",
    "results": "tsx scripts/generate-results-md.ts",
    "report": "playwright show-report results/html-report",
    "clean": "rm -rf results/runs results/regression-matrix.json results/playwright-report.json"
  }
}
```

---

## 5. Test suites — detailed specs

Each test must use Passmark's `runSteps` with a clear `userFlow` name. All flows must use Passmark's dynamic placeholders (`{{run.*}}`, `{{global.*}}`) where state crosses tests. Selectors and `data-testid` are forbidden — let Passmark do its job. Assertions must be in plain English, semantically meaningful, and lean on consensus where possible.

### 5.1 Journey 1 — Anonymous reader (`01-anonymous-reader.spec.ts`)

**Why it matters:** broadest coverage, no auth complexity, smoke test for the public surface area.

**Steps:**

1. Navigate to homepage.
2. Click into the "Featured" or trending section.
3. Open the first article.
4. Scroll to the bottom of the article.
5. Click the author's name to navigate to their profile.
6. Navigate to the `#BreakingAppsHackathon` tag page.
7. Attempt to bookmark a post (expect login wall).

**Assertions:**

- Homepage shows at least 3 article cards with titles and author names.
- The opened article displays a title, author byline, and body content.
- The author profile page shows the author's name, bio, and at least one published post.
- The hackathon tag page shows posts tagged with the hackathon.
- After the bookmark click, a login or signup prompt is visible.

### 5.2 Journey 2 — Authenticated author (`02-authenticated-author.spec.ts`)

**Why it matters:** the hero flow. This is what the article walks through in detail.

**Setup:** uses `HASHNODE_EMAIL` / `HASHNODE_PASSWORD`. Login should be a single Passmark step; on subsequent runs it's a cached Playwright action.

**Steps:**

1. Navigate to login.
2. Log in with credentials.
3. Click "Write" / start a new draft.
4. Enter title: `Passmark Hackathon Test Post {{run.dynamicId}}`.
5. Enter body: ~200 words of placeholder markdown including a code block and an image embed.
6. Add tags: `BreakingAppsHackathon`, `testing`, `automation`.
7. (Skip or stub cover image upload — see section 11 on risks.)
8. Save as draft.
9. Verify draft appears in the dashboard's drafts list.
10. **Do not actually publish** in the live Hashnode run — leave the draft. (See section 11.)

**Assertions:**

- After login, the dashboard or "Write" UI is visible.
- After the draft save, a "Saved" or "Draft" status indicator is visible.
- The draft with the matching dynamic title appears in the drafts list.

**Note for the agent:** in the Forem mirror of this test, the equivalent flow _does_ publish, because the Forem instance is throwaway. Article will explain this asymmetry honestly.

### 5.3 Journey 3 — Engagement loop (`03-engagement-loop.spec.ts`)

**Why it matters:** demonstrates Passmark's cross-test state via `{{global.*}}` and dual-account flows. Most entries won't bother. This is a differentiator.

**Prereq:** Journey 2 must run first in the same execution and store the draft URL or title in a `{{global.draftTitle}}` placeholder. If publishing is disabled on Hashnode, this journey runs only against Forem. Document this in the article.

**Steps (Forem version):**

1. Sign out current session (or use a fresh Playwright context).
2. Log in with the second account (`HASHNODE_EMAIL_2` / `FOREM_EMAIL_2`).
3. Search for the post by the title placeholder from Journey 2.
4. Open the post.
5. React/like the post.
6. Add a comment: `Great post! — automated comment {{run.dynamicId}}`.
7. Reply to own comment.
8. Bookmark the post.

**Assertions:**

- The post is found and opens correctly.
- The reaction count increments by 1 after the like (best-effort — vision assertion).
- The comment appears in the comment thread with the dynamic ID visible.
- The bookmark icon shows an active/filled state after clicking.

### 5.4 Journey 4 — Meta hackathon flow (`04-meta-hackathon.spec.ts`)

**Why it matters:** the article's emotional climax. The test watches itself.

**Steps:**

1. Navigate to `https://hashnode.com/hackathons/breaking-things`.
2. Verify hackathon page loads and shows prize information.
3. Navigate to `https://hashnode.com/n/breakingappshackathon` (or the tag URL).
4. Verify the tag page lists articles.
5. Search the tag page for the test author's username.
6. (Optional, after article publish) Verify the author's article is in the tag feed.

**Assertions:**

- Hackathon page displays "$4,000+" prize text and a participation count.
- Tag page shows at least one article with the hackathon tag.

### 5.5 Journey 5 — Visual + consensus assertions (`05-visual-assertions.spec.ts`)

**Why it matters:** showcases multi-model consensus assertions, which are Passmark's hardest-to-replicate-in-vanilla-Playwright feature.

**Steps:**

1. Navigate to a known Hashnode article that contains a code block, an embedded image, and a heading hierarchy. (Pick a stable popular post; document the URL in a constant.)
2. Wait for full render.

**Assertions (deliberately vision-heavy):**

- The article contains a code block with visible syntax highlighting (multiple distinct colors).
- The cover image is fully loaded and is not a broken-image placeholder.
- The heading hierarchy is logical: there is one H1 followed by H2/H3 sections.
- The "share" or social action area is visible near the article header or footer.
- Reading the article body, the content is coherent prose, not lorem ipsum or placeholder text.

Each assertion should produce a confidence score; the test should log scores even on pass.

---

## 6. The regression matrix

This is the centerpiece. It runs _only_ against Forem (Hashnode is read-only).

### 6.1 The seven regressions

Each is a git patch in `regressions/` that mutates the Forem source or its rendered HTML. If patching Forem source is too heavy (it's a Rails app), implement them as **runtime DOM mutations** injected via a Playwright init script that the harness toggles on/off per regression.

**Recommended approach: runtime DOM mutations.** Far simpler than patching Forem. Each "regression" is a small JS snippet the harness injects via `page.addInitScript` before the test runs. The article will be transparent about this.

| #   | Name                      | Mutation                                                    | Expected Passmark behavior                                                        |
| --- | ------------------------- | ----------------------------------------------------------- | --------------------------------------------------------------------------------- |
| 1   | `rename-cta`              | Rewrite text of "Publish" / "Submit" buttons to "Post Now"  | **Auto-heal.** Cache miss, AI re-discovers by intent, cache updates, test passes. |
| 2   | `reorder-fields`          | Swap order of title and tags inputs in the editor DOM       | **Auto-heal.** AI finds inputs by label/intent, not position.                     |
| 3   | `dom-restructure`         | Wrap publish button in 3 extra divs with random class names | **Auto-heal silently.** Accessibility tree unchanged.                             |
| 4   | `remove-bookmark`         | Hide bookmark button entirely (`display: none`)             | **Should fail.** Test step "Bookmark the post" cannot complete.                   |
| 5   | `broken-cover-image`      | Replace cover image `src` with a 404 URL                    | **Should fail.** Vision assertion catches broken image.                           |
| 6   | `misleading-confirmation` | Change toast text "Published!" to "Saved as draft."         | **Should fail.** Semantic assertion catches mismatch.                             |
| 7   | `artificial-delay`        | Add a 5s setTimeout before the publish button responds      | **Should pass** but the harness records timing delta.                             |

### 6.2 The harness — `scripts/run-regression-matrix.ts`

Behavior:

1. Verify Forem is up (HTTP 200 on `FOREM_BASE_URL`).
2. Run the baseline Forem suite once to warm Passmark's cache. Record results as the baseline.
3. For each regression in `regressions/`:
   a. Print a banner: `▶ REGRESSION 4/7: remove-bookmark`.
   b. Inject the corresponding mutation (set an env var the test fixtures read, or write a temp file the init script picks up).
   c. Run the relevant Forem spec(s) — not all 5; only the ones the regression actually touches. Each regression declares which specs to run in its metadata.
   d. Capture for each test: pass/fail, duration, assertion confidence scores, whether Passmark auto-healed (the cache for that step changed), error messages.
   e. Revert the mutation.
   f. Append a row to the in-memory results array.
4. Write `results/regression-matrix.json`.
5. Print a final summary table to the terminal (see section 9.3).
6. Exit with code 0 if every regression behaved as expected (auto-heal regressions passed, "should fail" regressions failed), 1 otherwise.

### 6.3 Detecting auto-heal vs. native pass

Passmark caches actions to Redis. To detect whether a step was auto-healed:

- Before each regression run, snapshot the relevant Redis keys (cache entries for the test steps in scope).
- After the run, diff. If a key's value changed, that step was re-discovered by the AI and re-cached → auto-heal happened.
- If the key is unchanged and the test passed → cached action still worked (DOM-restructure case, accessibility tree was stable).
- If the test failed → record the failure.

Implementation note: use `ioredis` to read Passmark's keys. Inspect Passmark's source on first setup to confirm the key naming convention; document it in `scripts/run-regression-matrix.ts` as a comment.

### 6.4 Output JSON shape

```json
{
  "generatedAt": "2026-05-08T14:30:00Z",
  "baseline": {
    "passed": 4,
    "failed": 0,
    "durationMs": 92340
  },
  "regressions": [
    {
      "id": "01-rename-cta",
      "name": "Rename CTA",
      "expected": "auto-heal",
      "actual": "auto-heal",
      "matchedExpectation": true,
      "specsRun": ["02-authenticated-author.spec.ts"],
      "passed": 1,
      "failed": 0,
      "durationMs": 38120,
      "cacheKeysChanged": 2,
      "assertionConfidences": [97, 94],
      "notes": "Cache miss on the publish button; AI re-discovered in 2.1s."
    }
  ]
}
```

---

## 7. Custom Playwright reporter — `scripts/pretty-reporter.ts`

Default Playwright output is fine but bland. The article will include terminal screenshots; make them look good.

Requirements:

- Use `chalk` for colors and `cli-table3` for tables.
- For each test: print a one-line status with spinner during run, then a final colored line: green ✓ for pass, red ✗ for fail, yellow ⚠ for flaky/retried.
- Per test, print a small indented block summarizing: number of Passmark steps, cache hit ratio, assertion count + average confidence.
- At the end of a run, print a summary box:

```
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  Passmark run summary
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  Project:          hashnode
  Tests:            5 passed, 0 failed
  Total duration:   2m 14s
  Passmark steps:   34 (29 cached, 5 AI-resolved)
  Cache hit rate:   85.3%
  AI cost (est):    $0.07
  Assertions:       18 passed, avg confidence 93.2
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
```

To get cache-hit data, the reporter listens for Passmark's events if exposed; if not, it tails the Passmark log lines. The agent should check Passmark's reporter API surface in the docs first.

---

## 8. `scripts/generate-results-md.ts`

Reads `results/regression-matrix.json` and produces `RESULTS.md` with:

1. Run metadata (timestamp, environment).
2. Baseline summary.
3. The full regression matrix as a markdown table:

| #   | Regression | Expected  | Actual    | ✓/✗ | Cache changes | Avg confidence | Notes |
| --- | ---------- | --------- | --------- | --- | ------------- | -------------- | ----- |
| 1   | Rename CTA | auto-heal | auto-heal | ✓   | 2             | 95.5           | …     |

4. A short narrative summary: "X of 7 regressions behaved as expected. Y false positives. Z false negatives."
5. A "What this proves" section the dev fills in manually after — leave a TODO marker.

This file is what gets pasted into the Hashnode article (or linked to from it).

---

## 9. Terminal UX requirements (taking this seriously)

This is the project's only UI. Treat it like one.

### 9.1 General rules

- All scripts use a consistent color scheme: cyan for headings, green for success, red for failure, yellow for warning, dim grey for metadata.
- Every long-running script prints a one-line "what I'm doing now" status, never goes silent for >5s without output.
- Every script prints a final summary block; no script ends with just a stack trace or empty stdout.
- All tables use box-drawing characters (`cli-table3` defaults are fine).
- Errors print actionable next steps: "Redis not reachable at redis://localhost:6379. Run `npm run setup` first."

### 9.2 Banner on every script start

```
┌──────────────────────────────────────────────────────────────┐
│  Breaking Apps Hackathon — Passmark suite                    │
│  Target: Hashnode (production)                               │
│  Run ID: 2026-05-08-14-30-22                                 │
└──────────────────────────────────────────────────────────────┘
```

### 9.3 Regression-matrix final summary

After `npm run regressions`, print:

```
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  Regression matrix — Forem
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

  #  Regression              Expected     Actual       Status   Conf
  ─────────────────────────────────────────────────────────────────────
  1  Rename CTA              auto-heal    auto-heal    ✓ pass   95.5
  2  Reorder fields          auto-heal    auto-heal    ✓ pass   93.0
  3  DOM restructure         auto-heal    cached       ✓ pass   97.0
  4  Remove bookmark         fail         fail         ✓ pass   —
  5  Broken cover image      fail         fail         ✓ pass   42.0
  6  Misleading confirmation fail         fail         ✓ pass   38.0
  7  Artificial delay        pass         pass (slow)  ✓ pass   91.0

  7/7 regressions matched expectation.
  Total AI calls: 14 — Total time: 8m 12s — Est. cost: $0.31
```

Right column "Conf" is the average assertion confidence on the run for that regression; for "fail" cases it shows the confidence of the failing assertion (low confidence = correctly caught).

### 9.4 Live progress for the matrix

While running, use a single rewriting line per regression:

```
[3/7] DOM restructure              ⠹ running spec 02-authenticated-author... (12s)
```

Use `ora` for spinners. When a regression finishes, replace the line with its final status.

---

## 10. README requirements

Sections, in order:

1. **What this is** — 3 sentences. Link to article when published.
2. **Setup** — copy-paste commands to clone, install, set env, run docker.
3. **Run the Hashnode suite** — `npm test`.
4. **Run the Forem suite** — `npm run setup && npm run test:forem`.
5. **Run the regression matrix** — `npm run regressions`, link to the generated `RESULTS.md`.
6. **What's in here** — short tour of folders.
7. **Troubleshooting** — Redis, OpenRouter rate limits, Forem boot issues, the "publish" caveat on Hashnode.
8. **Article** — link.
9. **Credits** — Passmark, Bug0, OpenRouter.

Aim for ~250 lines max. Long READMEs don't get read.

---

## 11. Risks, constraints, and explicit decisions

### 11.1 Hashnode publish flow

We do **not** want to spam real published articles to Hashnode during testing. Decision: Journey 2 against Hashnode stops at the draft-saved state. Only the Forem mirror of Journey 2 actually publishes. The article must explain this honestly — it's a feature of the test design, not a limitation.

### 11.2 Bot detection

The hackathon rules require apps that don't block automated browsers. Hashnode's signup likely has CAPTCHA. Decision: do **not** automate signup. Use pre-created accounts. Login flows that don't trigger CAPTCHA should work; if they do trigger CAPTCHA, document it in the article and route around it (use a session cookie loaded from `storageState`).

### 11.3 Forem boot issues

Forem self-host is a Rails monolith and can be flaky. Fallback order:

1. Forem official docker image.
2. **Ghost** (`ghost:5-alpine`) — if Forem won't boot in 10 minutes of effort.
3. A minimal Next.js blog scaffolded by the agent — only if both above fail. The article hook weakens but the entry still ships.

### 11.4 Passmark cache key inspection

If Passmark doesn't expose cache keys cleanly, the auto-heal detection in section 6.3 falls back to log parsing or AI-call-counting (count OpenRouter requests during the regression run; if >0, AI re-engaged). Document whichever method is used.

### 11.5 OpenRouter credits

Free credits are finite. The matrix harness should warn if any single run exceeds a configurable budget (default $1.00 estimated). Track AI calls and rough cost via OpenRouter's response headers.

### 11.6 Two-account flows

Engagement loop needs two accounts. If the dev only sets up one, Journey 3 should skip with a clear message, not fail. Use Playwright's `test.skip()` with a reason.

### 11.7 Hashnode UI changes mid-hackathon

Hashnode could ship a UI change during the 8 days. That's actually on-narrative — Passmark should auto-heal. If it doesn't, that's a real finding for the article. Either way, don't pin to specific UI strings in test step descriptions; describe by intent.

---

## 12. Out of scope

- CI/CD pipelines
- Deploying anything anywhere
- A web dashboard for results
- Performance benchmarks beyond what the reporter captures
- Comparing Passmark to other AI test tools (the article can mention vanilla Playwright; don't go further)
- Authoring the Hashnode article itself — the dev writes that. The PRD only covers the code and the data the article needs.

---

## 13. Acceptance checklist for the coding agent

Before declaring done, verify all of these:

- [ ] `npm install` completes without errors on a clean clone.
- [ ] `npm run setup` boots Redis and Forem; both reachable.
- [ ] `npm test` runs all 5 Hashnode specs green on first run.
- [ ] `npm test` runs all 5 Hashnode specs green on second run with cache hits >70%.
- [ ] `npm run test:forem` runs all 4 Forem specs green.
- [ ] `npm run regressions` completes all 7 regressions and writes a valid JSON.
- [ ] `npm run results` generates a valid `RESULTS.md`.
- [ ] Terminal output during all runs matches the look spec in section 9.
- [ ] README is complete and a stranger can follow it.
- [ ] `.env.example` exists; `.env` is gitignored.
- [ ] No real credentials are committed.
- [ ] Repo is public on GitHub and the Passmark repo is starred and forked from the same account.

---

## 14. Suggested build order (for the agent)

1. Repo skeleton, `package.json`, `tsconfig.json`, `playwright.config.ts`, `.env.example`.
2. Docker compose for Redis + Forem; `setup-forem.sh`.
3. Single smoke Passmark test against Hashnode homepage to confirm OpenRouter wiring works.
4. Custom reporter (`pretty-reporter.ts`) — get the look right early so all subsequent runs benefit.
5. Hashnode Journey 1, then 2, then 4, then 5. (Skip 3 on Hashnode.)
6. Forem suite mirroring 1, 2, 3, 5.
7. DOM-mutation injection mechanism + first regression (rename-cta) end-to-end as a vertical slice.
8. Remaining six regressions.
9. Regression matrix harness.
10. `generate-results-md.ts`.
11. README, polish, screenshots.
12. Hand off to Iyush for article + social.
