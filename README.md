# Breaking Hashnode with Passmark

A hackathon entry for [Breaking Apps](https://hashnode.com/hackathons/breaking-things) that tests Hashnode (production) using [Passmark](https://github.com/bug0inc/passmark) — an open-source AI regression testing framework built on Playwright. The same suite is mirrored against a self-hosted Ghost instance to run a 7-mutation regression matrix and measure whether Passmark auto-heals, catches real breaks, or handles both correctly.

> **Article:** _[link to be added after publishing]_

---

## Setup

**Prerequisites:** Node.js 20+, Docker Desktop, an OpenRouter API key (provided by the hackathon), a Hashnode account.

```bash
# 1. Clone and install
git clone https://github.com/Iyush/breaking-apps-hashnode
cd breaking-apps-hashnode
npm install
npx playwright install chromium

# 2. Configure credentials
cp .env.example .env
# Edit .env — add OPENROUTER_API_KEY, HASHNODE_EMAIL, HASHNODE_PASSWORD

# 3. Start Redis + Ghost (self-hosted "Forem" instance)
npm run setup
```

The setup script boots two Docker services (Redis on `:6379`, Ghost on `:2368`) and creates the Ghost admin account.

---

## Run the Hashnode suite

```bash
npm test
```

Runs 5 test journeys against live Hashnode. Journey 3 (engagement loop) is intentionally skipped — see [Troubleshooting](#troubleshooting). On the second run, Passmark replays cached Playwright actions and skips AI calls for previously-seen UI states.

---

## Run the Forem (Ghost) suite

```bash
npm run setup        # only needed once — skip if Docker is already running
npm run test:forem
```

Runs 4 journeys against the local Ghost instance. Journey 2 **publishes** a real post (Ghost is throwaway), which Journey 3 then engages with from a second account.

---

## Run the regression matrix

```bash
npm run regressions
```

Runs a baseline Forem suite to warm the cache, then applies 7 DOM mutations in sequence and checks whether Passmark auto-heals, correctly fails, or passes through:

| # | Regression | Mutation | Expected |
|---|-----------|----------|----------|
| 1 | Rename CTA | "Publish" → "Post Now" | Auto-heal |
| 2 | Reorder fields | Swap title/tags in DOM | Auto-heal |
| 3 | DOM restructure | Wrap button in 3 extra divs | Auto-heal (cached) |
| 4 | Remove bookmark | `display:none` on bookmark | Fail |
| 5 | Broken cover image | Replace image src with 404 | Fail |
| 6 | Misleading confirmation | "Published!" → "Saved as draft." | Fail |
| 7 | Artificial delay | 5s setTimeout on publish | Pass (slow) |

Results are written to `results/regression-matrix.json`. Generate a human-readable summary:

```bash
npm run results      # writes RESULTS.md
```

See [RESULTS.md](./RESULTS.md) for the last recorded run.

---

## What's in here

```
tests/hashnode/     5 Passmark spec files — anonymous reader, authenticated author,
                    engagement loop (skipped), meta hackathon flow, visual assertions
tests/forem/        4 Passmark spec files — same journeys against Ghost
regressions/        7 .patch files (JavaScript DOM mutation scripts) + index.ts metadata
scripts/            run-regression-matrix.ts  — the harness
                    generate-results-md.ts    — JSON → RESULTS.md
                    pretty-reporter.ts        — custom Playwright reporter
                    setup-forem.sh            — Docker health check + Ghost init
shared/             state-manager.ts          — cross-test state (published post URL)
docker/             docker-compose.yml        — Redis 7 + Ghost 5
results/            generated files (gitignored except .gitkeep)
```

---

## Troubleshooting

**Redis not reachable**
```bash
docker compose -f docker/docker-compose.yml up -d
# or
npm run setup
```

**Ghost not ready / 502 errors**
Ghost's SQLite database takes ~15s to initialize on first boot. Wait 30 seconds and retry. Check logs:
```bash
docker compose -f docker/docker-compose.yml logs ghost
```

**OpenRouter rate limits**
The harness has a budget guard (`AI_BUDGET_LIMIT=1.00` in `.env`). If you hit rate limits, re-run; the second run replays from cache and makes far fewer AI calls.

**Journey 2 on Hashnode fails at login (CAPTCHA)**
Hashnode may present a CAPTCHA on automated logins. If this happens, log in manually in a browser, export the session cookies, and save them as `storageState` in `.env`. See [Playwright docs on authentication](https://playwright.dev/docs/auth).

**Journey 3 (engagement loop) skipped on Hashnode**
This is intentional. The Hashnode suite leaves Journey 2 as a draft (not published) to avoid spamming production. Journey 3 runs the full engagement loop against Ghost — run `npm run test:forem` to see it in action.

**Ghost admin password rejected**
The default password is `Password123!`. If the Ghost container was started previously with a different password, reset it:
```bash
docker compose -f docker/docker-compose.yml down -v   # removes ghost-data volume
npm run setup
```

---

## Article

_Link to be added after publishing on Hashnode with `#BreakingAppsHackathon`._

---

## Credits

- [Passmark](https://github.com/bug0inc/passmark) — open-source AI regression testing by Bug0
- [OpenRouter](https://openrouter.ai) — unified AI gateway powering multi-model consensus assertions
- [Ghost](https://ghost.org) — self-hosted blog used as the regression lab ("Forem fallback")
- [Playwright](https://playwright.dev) — the browser automation backbone
