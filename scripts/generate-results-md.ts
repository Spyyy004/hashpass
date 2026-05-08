import fs from 'fs';
import path from 'path';
import dotenv from 'dotenv';

dotenv.config({ path: path.resolve(__dirname, '..', '.env') });

// ── Types ─────────────────────────────────────────────────────────────────────

interface BaselineResult {
  passed: number;
  failed: number;
  skipped?: number;
  durationMs: number;
}

interface RegressionResult {
  id: string;
  name: string;
  expected: string;
  actual: string;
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
  baseline: BaselineResult;
  regressions: RegressionResult[];
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function formatMs(ms: number): string {
  if (ms < 1000) return `${ms}ms`;
  if (ms < 60_000) return `${(ms / 1000).toFixed(1)}s`;
  const m = Math.floor(ms / 60_000);
  const s = Math.floor((ms % 60_000) / 1000);
  return `${m}m ${s}s`;
}

function avgConf(confidences: number[]): string {
  if (!confidences || confidences.length === 0) return '—';
  const avg = confidences.reduce((a, b) => a + b, 0) / confidences.length;
  return avg.toFixed(1);
}

// ── Main ──────────────────────────────────────────────────────────────────────

function main(): void {
  const matrixPath = path.join(process.cwd(), 'results', 'regression-matrix.json');
  const outputPath = path.join(process.cwd(), 'RESULTS.md');

  if (!fs.existsSync(matrixPath)) {
    console.error('ERROR: results/regression-matrix.json not found.');
    console.error('Run `npm run regressions` first to generate it.');
    process.exit(1);
  }

  const data: RegressionMatrix = JSON.parse(fs.readFileSync(matrixPath, 'utf-8'));

  const lines: string[] = [];

  // ── Header ─────────────────────────────────────────────────────────────────
  lines.push('# Regression Matrix Results');
  lines.push('');
  lines.push(
    `> Generated: ${new Date(data.generatedAt).toLocaleString('en-US', {
      timeZone: 'UTC',
      dateStyle: 'long',
      timeStyle: 'short',
    })} UTC`
  );
  lines.push(`>`);
  lines.push(`> Target: Forem / Ghost (${process.env.FOREM_BASE_URL ?? 'http://localhost:2368'})`);
  lines.push(`>`);
  lines.push(`> Stack: Passmark + Playwright + OpenRouter`);
  lines.push('');

  // ── Baseline ───────────────────────────────────────────────────────────────
  lines.push('## Baseline');
  lines.push('');
  lines.push(
    `The Forem suite was run once without any mutations to warm the Passmark cache.`
  );
  lines.push('');
  lines.push('| Metric | Value |');
  lines.push('|--------|-------|');
  lines.push(`| Tests passed | ${data.baseline.passed} |`);
  lines.push(`| Tests failed | ${data.baseline.failed} |`);
  lines.push(`| Duration | ${formatMs(data.baseline.durationMs)} |`);
  lines.push('');

  // ── Regression matrix table ────────────────────────────────────────────────
  lines.push('## Regression Matrix');
  lines.push('');
  lines.push(
    '| # | Regression | Expected | Actual | ✓/✗ | Cache Δ | Avg confidence | Notes |'
  );
  lines.push(
    '|---|-----------|----------|--------|:---:|---------|----------------|-------|'
  );

  for (let i = 0; i < data.regressions.length; i++) {
    const r = data.regressions[i];
    const status = r.matchedExpectation ? '✓' : '✗';
    const conf = avgConf(r.assertionConfidences);
    lines.push(
      `| ${i + 1} | ${r.name} | \`${r.expected}\` | \`${r.actual}\` | ${status} | ${r.cacheKeysChanged} | ${conf} | ${r.notes} |`
    );
  }

  lines.push('');

  // ── Summary narrative ──────────────────────────────────────────────────────
  lines.push('## Summary');
  lines.push('');

  const matched = data.regressions.filter((r) => r.matchedExpectation).length;
  const total = data.regressions.length;
  const autoHealExpected = data.regressions.filter((r) => r.expected === 'auto-heal');
  const failExpected = data.regressions.filter((r) => r.expected === 'fail');
  const passExpected = data.regressions.filter((r) => r.expected === 'pass');

  const autoHealMatched = autoHealExpected.filter((r) => r.matchedExpectation).length;
  const failMatched = failExpected.filter((r) => r.matchedExpectation).length;
  const passMatched = passExpected.filter((r) => r.matchedExpectation).length;

  lines.push(`**${matched} of ${total} regressions behaved as expected.**`);
  lines.push('');
  lines.push(
    `- **Auto-heal** (Passmark re-discovers UI by intent): ${autoHealMatched}/${autoHealExpected.length} ✓`
  );
  lines.push(
    `- **Should fail** (breaking changes Passmark correctly detects): ${failMatched}/${failExpected.length} ✓`
  );
  lines.push(
    `- **Should pass** (non-breaking changes, timing only): ${passMatched}/${passExpected.length} ✓`
  );
  lines.push('');

  if (matched < total) {
    const unexpected = data.regressions.filter((r) => !r.matchedExpectation);
    lines.push('### Unexpected results');
    lines.push('');
    for (const r of unexpected) {
      lines.push(
        `- **${r.name}**: expected \`${r.expected}\` but got \`${r.actual}\`. ${r.notes}`
      );
    }
    lines.push('');
  }

  // ── What this proves ───────────────────────────────────────────────────────
  lines.push('## What this proves');
  lines.push('');
  lines.push(
    '<!-- TODO: Fill in manually after reviewing results. Suggested talking points: -->'
  );
  lines.push('<!--');
  lines.push(
    '  1. Passmark\'s intent-based selectors survive UI renames and DOM restructuring (regressions 1–3).'
  );
  lines.push(
    '  2. Passmark correctly detects genuinely breaking changes — missing UI elements and wrong confirmation text (regressions 4–6).'
  );
  lines.push(
    '  3. Passmark handles timing degradation gracefully without false positives (regression 7).'
  );
  lines.push('  4. The auto-heal mechanism updated cached selectors in Redis when needed.');
  lines.push('-->');
  lines.push('');
  lines.push(
    '_Replace this section with your analysis after reviewing the results above._'
  );
  lines.push('');

  // ── Footer ─────────────────────────────────────────────────────────────────
  lines.push('---');
  lines.push('');
  lines.push(
    '*Generated by `npm run results` — [source](https://github.com/Iyush/breaking-apps-hashnode)*'
  );

  // Write file
  fs.writeFileSync(outputPath, lines.join('\n'));

  console.log(`✓ RESULTS.md generated at ${outputPath}`);
  console.log(`  ${total} regressions, ${matched} matched expectation.`);
}

main();
