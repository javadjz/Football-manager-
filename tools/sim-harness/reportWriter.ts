import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { runParity, runTactics } from './scenarios/parityAndTactics';
import type { runMacro, runStress } from './scenarios/macroAndStress';
import type { SeasonMetrics } from './metricsCollector';

export type HarnessMode = 'all' | 'parity' | 'tactics' | 'macro' | 'stress';
export interface HarnessOptions {
  mode: HarnessMode;
  seasons: number;
  runs: number;
  seed: number;
}
export interface HarnessReport {
  schemaVersion: 1;
  options: HarnessOptions;
  parity?: ReturnType<typeof runParity>;
  tactics?: ReturnType<typeof runTactics>;
  macro?: Awaited<ReturnType<typeof runMacro>>;
  stress?: Awaited<ReturnType<typeof runStress>>;
  errors: { scenario: Exclude<HarnessMode, 'all'>; message: string }[];
}
export function hasFailures(report: HarnessReport): boolean {
  const selected = report.options.mode;
  const missing = (['parity', 'tactics', 'macro', 'stress'] as const).some(
    (mode) => (selected === mode || selected === 'all') && !report[mode],
  );
  return (
    missing ||
    report.errors.length > 0 ||
    !!report.parity?.some(
      (r) => r.skipMismatches > 0 || [...r.parity, ...r.baseline].some((c) => c.status === 'fail'),
    ) ||
    (!!report.tactics &&
      (!report.tactics.gegenpress.rulePass || Object.values(report.tactics.checks).includes('fail'))) ||
    !!report.macro?.some(
      (r) =>
        r.error ||
        r.completedSeasons !== r.requestedSeasons ||
        r.matches !== r.expectedMatches ||
        r.softChecks.some(
          (c) =>
            c.status === 'fail' &&
            (c.metric !== 'fiveStarL11Season' || r.requestedSeasons >= 12 || Number.isFinite(c.value)),
        ),
    ) ||
    !!report.stress?.some((r) => !r.passed)
  );
}

const seasonColumns = [
  'seed',
  'season',
  'matches',
  'meanOvr',
  'ovrDrift',
  'goalkeeperPercent',
  'elite90',
  'chronicDebtCount',
  'chronicDebtPercent',
  'meanValue',
  'inflation',
  'transfers',
  'cash',
  'monthlyIncome',
  'monthlyExpenses',
  'fiveStarL11Season',
] as const satisfies readonly (keyof SeasonMetrics)[];

function csvCell(value: number | null): string {
  return value !== null && Number.isFinite(value) ? String(value) : '';
}

/** Always emit both outputs, even if a scenario fails or no season completes.
 * Non-finite/unobserved statistics are serialized as null (JSON) or empty (CSV).
 */
export async function writeReport(report: HarnessReport, directory = 'reports'): Promise<void> {
  const failed = hasFailures(report);
  const seasons = report.macro?.flatMap((run) => run.rows) ?? [];
  if (report.parity) {
    console.table(
      report.parity.flatMap((r) =>
        r.parity.map((c) => ({
          gap: r.gap,
          matches: r.matches,
          ...c,
          skipMismatches: r.skipMismatches,
        })),
      ),
    );
    console.table(report.parity.flatMap((r) => r.baseline));
  }
  if (report.tactics) {
    console.table(report.tactics.rows);
    console.table(report.tactics.styleRates);
    console.table(report.tactics.checks);
    console.table(report.tactics.gegenpress);
  }
  if (report.macro) {
    console.table(report.macro.map(({ rows: _rows, softChecks: _softChecks, ...run }) => run));
    console.table(report.macro.flatMap((r) => r.softChecks.map((c) => ({ seed: r.seed, ...c }))));
    console.table(seasons);
  }
  if (report.stress) console.table(report.stress);
  if (report.errors.length) console.table(report.errors);
  await mkdir(directory, { recursive: true });
  const csv =
    [
      seasonColumns.join(','),
      ...seasons.map((row) => seasonColumns.map((column) => csvCell(row[column])).join(',')),
    ].join('\n') + '\n';
  await Promise.all([
    writeFile(
      join(directory, 'summary.json'),
      JSON.stringify({ ...report, passed: !failed }, null, 2) + '\n',
      'utf8',
    ),
    writeFile(join(directory, 'seasons.csv'), csv, 'utf8'),
  ]);
  console.log(
    `Harness ${failed ? 'FAIL' : 'PASS'} — ${join(directory, 'summary.json')}, ${join(directory, 'seasons.csv')}`,
  );
}
