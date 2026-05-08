import type {
  Reporter,
  FullConfig,
  Suite,
  TestCase,
  TestResult,
  FullResult,
} from '@playwright/test/reporter';
import chalk from 'chalk';
import Table from 'cli-table3';

interface TestSummary {
  title: string;
  status: TestResult['status'];
  durationMs: number;
  annotations: { type: string; description?: string }[];
  errorMessage?: string;
  retry: number;
}

class PrettyReporter implements Reporter {
  private projectName = '';
  private runId = '';
  private suiteStartTime = 0;
  private testSummaries: TestSummary[] = [];
  private testStartTimes = new Map<string, number>();

  onBegin(_config: FullConfig, suite: Suite): void {
    this.suiteStartTime = Date.now();
    this.runId = new Date()
      .toISOString()
      .slice(0, 19)
      .replace('T', '-')
      .replace(/:/g, '-');

    // Derive project name from the suite title or first project
    const firstProject = suite.suites?.[0];
    this.projectName = firstProject?.title ?? 'unknown';

    const target =
      this.projectName === 'hashnode'
        ? 'Hashnode (production)'
        : `Forem / Ghost (${process.env.FOREM_BASE_URL ?? 'http://localhost:2368'})`;

    console.log('');
    console.log(
      chalk.cyan(
        '┌──────────────────────────────────────────────────────────────┐'
      )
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
        `  Run ID: ${this.runId}`.padEnd(62) +
        chalk.cyan('│')
    );
    console.log(
      chalk.cyan(
        '└──────────────────────────────────────────────────────────────┘'
      )
    );
    console.log('');

    const total = countTests(suite);
    console.log(chalk.dim(`  Running ${total} test(s) in project: ${this.projectName}`));
    console.log('');
  }

  onTestBegin(test: TestCase, _result: TestResult): void {
    this.testStartTimes.set(test.id, Date.now());
    const label = shortTitle(test);
    process.stdout.write(chalk.dim(`  ⠹ ${label}...\n`));
  }

  onTestEnd(test: TestCase, result: TestResult): void {
    const start = this.testStartTimes.get(test.id) ?? Date.now();
    const durationMs = Date.now() - start;
    const label = shortTitle(test);

    // Status icon
    let icon: string;
    let titleColor: (s: string) => string;
    if (result.status === 'passed') {
      icon = chalk.green('✓');
      titleColor = chalk.green;
    } else if (result.status === 'failed' || result.status === 'timedOut') {
      icon = chalk.red('✗');
      titleColor = chalk.red;
    } else if (result.status === 'skipped') {
      icon = chalk.yellow('–');
      titleColor = chalk.yellow;
    } else {
      icon = chalk.yellow('⚠');
      titleColor = chalk.yellow;
    }

    const duration = chalk.dim(`(${formatMs(durationMs)})`);
    const retryTag = result.retry > 0 ? chalk.yellow(` [retry ${result.retry}]`) : '';
    console.log(`  ${icon} ${titleColor(label)} ${duration}${retryTag}`);

    // Print AI Summary annotations as indented metadata
    const aiAnnotations = result.annotations.filter(
      (a) => a.type === 'AI Summary' || a.type === 'passmark'
    );
    if (aiAnnotations.length > 0) {
      for (const ann of aiAnnotations) {
        if (ann.description) {
          console.log(chalk.dim(`     ${ann.description}`));
        }
      }
    }

    // Print first error line for failures
    if (result.status === 'failed' && result.error?.message) {
      const firstLine = result.error.message.split('\n')[0].slice(0, 120);
      console.log(chalk.red(`     Error: ${firstLine}`));
    }

    if (result.status === 'skipped') {
      const skipAnnotation = result.annotations.find((a) => a.type === 'skip');
      if (skipAnnotation?.description) {
        console.log(chalk.dim(`     Skipped: ${skipAnnotation.description}`));
      }
    }

    this.testSummaries.push({
      title: label,
      status: result.status,
      durationMs,
      annotations: result.annotations,
      errorMessage: result.error?.message,
      retry: result.retry,
    });
  }

  onEnd(_result: FullResult): void {
    const totalDuration = Date.now() - this.suiteStartTime;

    const passed = this.testSummaries.filter((t) => t.status === 'passed').length;
    const failed = this.testSummaries.filter(
      (t) => t.status === 'failed' || t.status === 'timedOut'
    ).length;
    const skipped = this.testSummaries.filter((t) => t.status === 'skipped').length;

    // Estimate AI calls from annotation count
    const totalAnnotations = this.testSummaries.reduce(
      (sum, t) => sum + t.annotations.filter((a) => a.type === 'AI Summary' || a.type === 'passmark').length,
      0
    );

    console.log('');
    console.log(
      chalk.bold(
        '━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━'
      )
    );
    console.log(chalk.bold('  Passmark run summary'));
    console.log(
      chalk.bold(
        '━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━'
      )
    );

    const table = new Table({
      chars: {
        top: '', 'top-mid': '', 'top-left': '', 'top-right': '',
        bottom: '', 'bottom-mid': '', 'bottom-left': '', 'bottom-right': '',
        left: '  ', 'left-mid': '', mid: '', 'mid-mid': '',
        right: '', 'right-mid': '', middle: '  ',
      },
      style: { border: [], head: [] },
    });

    const passStr = passed > 0 ? chalk.green(`${passed} passed`) : '';
    const failStr = failed > 0 ? chalk.red(`${failed} failed`) : '';
    const skipStr = skipped > 0 ? chalk.yellow(`${skipped} skipped`) : '';
    const testLine = [passStr, failStr, skipStr].filter(Boolean).join(', ');

    table.push(
      [chalk.dim('Project:'), chalk.white(this.projectName)],
      [chalk.dim('Tests:'), testLine || chalk.dim('none')],
      [chalk.dim('Total duration:'), chalk.white(formatMs(totalDuration))],
      [chalk.dim('AI annotations:'), chalk.white(String(totalAnnotations))],
      [chalk.dim('Run ID:'), chalk.dim(this.runId)]
    );

    console.log(table.toString());
    console.log(
      chalk.bold(
        '━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━'
      )
    );
    console.log('');
  }

  printsToStdio(): boolean {
    return true;
  }
}

function shortTitle(test: TestCase): string {
  return test.titlePath().filter(Boolean).slice(-2).join(' › ');
}

function formatMs(ms: number): string {
  if (ms < 1000) return `${ms}ms`;
  if (ms < 60_000) return `${(ms / 1000).toFixed(1)}s`;
  const m = Math.floor(ms / 60_000);
  const s = Math.floor((ms % 60_000) / 1000);
  return `${m}m ${s}s`;
}

function countTests(suite: Suite): number {
  let count = suite.tests?.length ?? 0;
  for (const child of suite.suites ?? []) {
    count += countTests(child);
  }
  return count;
}

export default PrettyReporter;
