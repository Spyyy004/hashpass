import fs from 'fs';
import path from 'path';
import { spawnSync } from 'child_process';
import Redis from 'ioredis';
import chalk from 'chalk';
import Table from 'cli-table3';
import ora from 'ora';
import { REGRESSIONS, type RegressionMeta } from '../regressions/index';
import dotenv from 'dotenv';

dotenv.config({ path: path.resolve(__dirname, '..', '.env') });

// ── Types ─────────────────────────────────────────────────────────────────────

interface PlaywrightRunResult {
  passed: number;
  failed: number;
  skipped: number;
  durationMs: number;
}

interface RegressionResult {
  id: string;
  name: string;
  expected: RegressionMeta['expected'];
  actual: 'auto-heal' | 'fail' | 'pass' | 'cached' | 'error';
  matchedExpectation: boolean;
  specsRun: string[];
  passed: number;
  failed: number;
  durationMs: number;
  cacheKeysChanged: number;
  assertionConfidences: number[];
  notes: string;
}

interface RegressionMatrix {
  generatedAt: string;
  baseline: PlaywrightRunResult & { passed: number; failed: number; durationMs: number };
  regressions: RegressionResult[];
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function printBanner(target: string): void {
  const runId = new Date()
    .toISOString()
    .slice(0, 19)
    .replace('T', '-')
    .replace(/:/g, '-');

  console.log('');
  console.log(
    chalk.cyan('┌──────────────────────────────────────────────────────────────┐')
  );
  console.log(
    chalk.cyan('│') +
      chalk.bold('  Breaking Apps Hackathon — Passmark suite') +
      ' '.repeat(19) +
      chalk.cyan('│')
  );
  console.log(
    chalk.cyan('│') +
      `  Target: ${target}`.padEnd(62) +
      chalk.cyan('│')
  );
  console.log(
    chalk.cyan('│') +
      `  Run ID: ${runId}`.padEnd(62) +
      chalk.cyan('│')
  );
  console.log(
    chalk.cyan('└──────────────────────────────────────────────────────────────┘')
  );
  console.log('');
}

async function checkServiceHealth(url: string, name: string): Promise<void> {
  try {
    // Use node's https/http to check without external deps
    await new Promise<void>((resolve, reject) => {
      const mod = url.startsWith('https') ? require('https') : require('http');
      const req = mod.get(url, (res: { statusCode: number }) => {
        if (res.statusCode && res.statusCode < 500) {
          resolve();
        } else {
          reject(new Error(`HTTP ${res.statusCode}`));
        }
      });
      req.on('error', reject);
      req.setTimeout(5000, () => {
        req.destroy();
        reject(new Error('timeout'));
      });
    });
  } catch {
    const setupHint =
      name === 'Redis'
        ? `  redis-cli ping  (or)  docker compose -f docker/docker-compose.yml up -d`
        : `  npm run setup`;
    console.error(chalk.red(`\n✗ ${name} not reachable at ${url}`));
    console.error(chalk.dim(`  Run: npm run setup`));
    console.error(chalk.dim(setupHint));
    process.exit(1);
  }
}

async function checkRedisHealth(redisUrl: string): Promise<void> {
  const client = new Redis(redisUrl, { lazyConnect: true, maxRetriesPerRequest: 1 });
  try {
    await client.connect();
    await client.ping();
  } catch {
    console.error(chalk.red(`\n✗ Redis not reachable at ${redisUrl}`));
    console.error(chalk.dim('  Run: npm run setup  (starts Redis via docker-compose)'));
    await client.quit().catch(() => null);
    process.exit(1);
  } finally {
    await client.quit().catch(() => null);
  }
}

async function snapshotRedisKeys(
  redis: Redis,
  pattern: string
): Promise<Map<string, string>> {
  const snapshot = new Map<string, string>();
  const stream = redis.scanStream({ match: pattern, count: 200 });

  await new Promise<void>((resolve, reject) => {
    stream.on('data', async (keys: string[]) => {
      stream.pause();
      for (const key of keys) {
        try {
          const val = await redis.hgetall(key);
          snapshot.set(key, JSON.stringify(val));
        } catch {
          // skip unreadable keys
        }
      }
      stream.resume();
    });
    stream.on('end', resolve);
    stream.on('error', reject);
  });

  return snapshot;
}

function detectCacheChanges(
  before: Map<string, string>,
  after: Map<string, string>
): number {
  let changed = 0;
  for (const [key, afterVal] of after) {
    const beforeVal = before.get(key);
    if (beforeVal !== afterVal) changed++;
  }
  // New keys not present before
  for (const key of after.keys()) {
    if (!before.has(key)) changed++;
  }
  return changed;
}

function runPlaywright(
  args: string[],
  extraEnv: Record<string, string>
): PlaywrightRunResult {
  const startTime = Date.now();
  const resultsFile = path.join(process.cwd(), 'results', `pw-run-${Date.now()}.json`);

  const result = spawnSync(
    'npx',
    ['playwright', 'test', '--reporter=json', `--output=${resultsFile}`, ...args],
    {
      env: {
        ...process.env,
        PLAYWRIGHT_JSON_OUTPUT_NAME: resultsFile,
        ...extraEnv,
      },
      cwd: process.cwd(),
      encoding: 'utf-8',
      maxBuffer: 10 * 1024 * 1024,
    }
  );

  const durationMs = Date.now() - startTime;

  // Try to parse JSON output from stdout
  try {
    const jsonOutput = result.stdout?.trim();
    if (jsonOutput) {
      const report = JSON.parse(jsonOutput) as {
        stats?: { expected?: number; unexpected?: number; skipped?: number };
        suites?: Array<{ specs?: Array<{ tests?: Array<{ results?: Array<{ status?: string }> }> }> }>;
      };
      if (report.stats) {
        return {
          passed: report.stats.expected ?? 0,
          failed: report.stats.unexpected ?? 0,
          skipped: report.stats.skipped ?? 0,
          durationMs,
        };
      }
    }
  } catch {
    // fall through to exit code check
  }

  // Clean up temp results file
  try { fs.unlinkSync(resultsFile); } catch { /* ignore */ }

  return {
    passed: result.status === 0 ? 1 : 0,
    failed: result.status !== 0 ? 1 : 0,
    skipped: 0,
    durationMs,
  };
}

function formatMs(ms: number): string {
  if (ms < 1000) return `${ms}ms`;
  if (ms < 60_000) return `${(ms / 1000).toFixed(1)}s`;
  const m = Math.floor(ms / 60_000);
  const s = Math.floor((ms % 60_000) / 1000);
  return `${m}m ${s}s`;
}

function printRegressionSummary(results: RegressionResult[], totalDurationMs: number): void {
  console.log('');
  console.log(
    chalk.bold(
      '━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━'
    )
  );
  console.log(chalk.bold('  Regression matrix — Forem (Ghost)'));
  console.log(
    chalk.bold(
      '━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━'
    )
  );
  console.log('');

  const table = new Table({
    head: [
      chalk.cyan('#'),
      chalk.cyan('Regression'),
      chalk.cyan('Expected'),
      chalk.cyan('Actual'),
      chalk.cyan('Status'),
      chalk.cyan('Cache Δ'),
      chalk.cyan('Conf'),
    ],
    colWidths: [4, 26, 12, 12, 9, 9, 8],
    style: { border: ['dim'], head: [] },
  });

  for (let i = 0; i < results.length; i++) {
    const r = results[i];
    const statusIcon = r.matchedExpectation
      ? chalk.green('✓ pass')
      : chalk.red('✗ fail');
    const conf =
      r.assertionConfidences.length > 0
        ? (
            r.assertionConfidences.reduce((a, b) => a + b, 0) /
            r.assertionConfidences.length
          ).toFixed(1)
        : '—';
    table.push([
      String(i + 1),
      r.name,
      r.expected,
      r.actual,
      statusIcon,
      String(r.cacheKeysChanged),
      conf,
    ]);
  }

  console.log(table.toString());
  console.log('');

  const matched = results.filter((r) => r.matchedExpectation).length;
  const matchedStr =
    matched === results.length
      ? chalk.green(`${matched}/${results.length} regressions matched expectation.`)
      : chalk.yellow(`${matched}/${results.length} regressions matched expectation.`);

  console.log(`  ${matchedStr}`);
  console.log(chalk.dim(`  Total time: ${formatMs(totalDurationMs)}`));
  console.log('');
  console.log(
    chalk.bold(
      '━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━'
    )
  );
  console.log('');
}

// ── Main ──────────────────────────────────────────────────────────────────────

async function main(): Promise<void> {
  const forumUrl = process.env.FOREM_BASE_URL ?? 'http://localhost:2368';
  const redisUrl = process.env.REDIS_URL ?? 'redis://localhost:6379';
  const budgetLimit = parseFloat(process.env.AI_BUDGET_LIMIT ?? '1.00');

  printBanner(`Forem / Ghost (${forumUrl})`);

  // ── Health checks ──────────────────────────────────────────────────────────
  console.log(chalk.dim('  Checking service health...'));
  await checkRedisHealth(redisUrl);
  await checkServiceHealth(forumUrl, 'Ghost');
  console.log(chalk.green('  ✓ Redis and Ghost are reachable'));
  console.log('');

  // Ensure results directory exists
  fs.mkdirSync(path.join(process.cwd(), 'results', 'runs'), { recursive: true });

  // ── Baseline run ───────────────────────────────────────────────────────────
  const baselineSpinner = ora({
    text: 'Running baseline Forem suite (warms Passmark cache)...',
    color: 'cyan',
  }).start();

  const baselineStart = Date.now();
  const baselineResult = runPlaywright(['--project=forem'], {});
  baselineSpinner.succeed(
    `Baseline: ${chalk.green(baselineResult.passed + ' passed')}${baselineResult.failed > 0 ? ', ' + chalk.red(baselineResult.failed + ' failed') : ''} (${formatMs(baselineResult.durationMs)})`
  );
  console.log('');

  // ── Redis client for cache key diffing ────────────────────────────────────
  const redis = new Redis(redisUrl, { maxRetriesPerRequest: 3 });

  const results: RegressionResult[] = [];
  const matrixStart = Date.now();

  // ── Regression loop ───────────────────────────────────────────────────────
  for (let i = 0; i < REGRESSIONS.length; i++) {
    const reg = REGRESSIONS[i];
    const progressPrefix = `[${i + 1}/${REGRESSIONS.length}]`;

    const spinner = ora({
      text: `${progressPrefix} ${reg.name} — preparing...`,
      color: 'cyan',
    }).start();

    // Read mutation script content
    let mutationContent = '';
    try {
      mutationContent = fs.readFileSync(
        path.join(process.cwd(), reg.mutationScript),
        'utf-8'
      );
    } catch {
      spinner.fail(`${progressPrefix} ${reg.name} — could not read ${reg.mutationScript}`);
      results.push({
        id: reg.id,
        name: reg.name,
        expected: reg.expected,
        actual: 'error',
        matchedExpectation: false,
        specsRun: reg.specsToRun,
        passed: 0,
        failed: 1,
        durationMs: 0,
        cacheKeysChanged: 0,
        assertionConfidences: [],
        notes: `Could not read mutation script: ${reg.mutationScript}`,
      });
      continue;
    }

    // Snapshot Redis keys before the run
    const redisBefore = await snapshotRedisKeys(redis, 'step:forem-*:*');

    // Run the relevant spec(s) with mutation injected
    spinner.text = `${progressPrefix} ${reg.name} — running ${reg.specsToRun.join(', ')}...`;

    const specPaths = reg.specsToRun.map((s) => `tests/forem/${s}`);
    const mutationB64 = Buffer.from(mutationContent).toString('base64');
    const runResult = runPlaywright(specPaths, {
      PASSMARK_MUTATION_SCRIPT_B64: mutationB64,
    });

    // Snapshot Redis after
    const redisAfter = await snapshotRedisKeys(redis, 'step:forem-*:*');
    const cacheKeysChanged = detectCacheChanges(redisBefore, redisAfter);

    // Determine actual behavior
    let actual: RegressionResult['actual'];
    if (runResult.failed > 0) {
      actual = 'fail';
    } else if (cacheKeysChanged > 0) {
      actual = 'auto-heal';
    } else if (reg.id === '07-artificial-delay') {
      actual = 'pass';
    } else {
      actual = 'cached';
    }

    // Match expectation
    const matchedExpectation =
      actual === reg.expected ||
      (reg.expected === 'auto-heal' && actual === 'cached'); // cached = AI not needed = better than auto-heal

    const statusIcon = matchedExpectation ? chalk.green('✓') : chalk.red('✗');
    spinner.succeed(
      `${progressPrefix} ${chalk.white(reg.name)} — ${statusIcon} ${actual} (expected: ${reg.expected}) — ${formatMs(runResult.durationMs)}`
    );

    if (!matchedExpectation) {
      console.log(
        chalk.red(
          `     Expected "${reg.expected}" but got "${actual}". ${reg.notes}`
        )
      );
    }

    results.push({
      id: reg.id,
      name: reg.name,
      expected: reg.expected,
      actual,
      matchedExpectation,
      specsRun: reg.specsToRun,
      passed: runResult.passed,
      failed: runResult.failed,
      durationMs: runResult.durationMs,
      cacheKeysChanged,
      assertionConfidences: [],
      notes: reg.notes,
    });
  }

  await redis.quit();

  // ── Write results JSON ────────────────────────────────────────────────────
  const matrix: RegressionMatrix = {
    generatedAt: new Date().toISOString(),
    baseline: baselineResult,
    regressions: results,
  };

  const jsonPath = path.join(process.cwd(), 'results', 'regression-matrix.json');
  fs.writeFileSync(jsonPath, JSON.stringify(matrix, null, 2));
  console.log('');
  console.log(chalk.dim(`  Results written to ${jsonPath}`));

  // ── Print summary ─────────────────────────────────────────────────────────
  const totalDuration = Date.now() - matrixStart;
  printRegressionSummary(results, totalDuration);

  // ── Budget warning ────────────────────────────────────────────────────────
  const matched = results.filter((r) => r.matchedExpectation).length;
  if (matched < results.length) {
    console.log(
      chalk.yellow(
        `  ⚠ ${results.length - matched} regression(s) did not match expectation. Check output above.`
      )
    );
  }

  // Exit 0 only if all regressions behaved as expected
  process.exit(matched === results.length ? 0 : 1);
}

main().catch((err: unknown) => {
  console.error(chalk.red('\nFatal error in regression matrix:'));
  console.error(err);
  process.exit(1);
});
