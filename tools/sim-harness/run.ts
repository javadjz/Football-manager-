import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { runParity, runTactics } from './scenarios/parityAndTactics';
import { runMacro, runStress } from './scenarios/macroAndStress';
import { hasFailures, writeReport, type HarnessOptions, type HarnessReport } from './reportWriter';

const modes = ['all', 'parity', 'tactics', 'macro', 'stress'] as const;
export function parseArgs(args: readonly string[]): HarnessOptions {
  const opts: HarnessOptions = { mode: 'all', seasons: 20, runs: 10, seed: 2026 };
  // npm sim:all can supply an initial --mode=all; the last explicit flag wins.
  for (const arg of args) {
    const match = /^--(mode|seasons|runs|seed)=(.+)$/.exec(arg);
    if (!match) throw Error('Invalid argument: ' + arg);
    const [, key, value] = match;
    if (key === 'mode') {
      if (!modes.some((m) => m === value)) throw Error('Invalid mode: ' + value);
      opts.mode = value as HarnessOptions['mode'];
    } else if (key === 'seasons' || key === 'runs' || key === 'seed') {
      const n = Number(value);
      if (
        !/^\d+$/.test(value ?? '') ||
        !Number.isSafeInteger(n) ||
        n < (key === 'seed' ? 0 : 1) ||
        (key === 'seed' && n > 0xffffffff)
      )
        throw Error('Invalid ' + key + ': ' + value);
      opts[key] = n;
    }
  }
  return opts;
}
export async function runHarness(options: HarnessOptions): Promise<HarnessReport> {
  const report: HarnessReport = { schemaVersion: 1, options, errors: [] };
  const scenario = async (mode: Exclude<HarnessOptions['mode'], 'all'>, fn: () => void | Promise<void>) => {
    if (options.mode !== mode && options.mode !== 'all') return;
    console.log('Running ' + mode + '...');
    try {
      await fn();
    } catch (error) {
      report.errors.push({ scenario: mode, message: error instanceof Error ? error.message : String(error) });
      console.error(mode + ': ' + report.errors.at(-1)?.message);
    }
  };
  await scenario('parity', () => {
    report.parity = runParity(options.seed);
  });
  await scenario('tactics', () => {
    report.tactics = runTactics(options.seed);
  });
  await scenario('macro', async () => {
    report.macro = await runMacro(options.seed, options.runs, options.seasons, console.log);
  });
  await scenario('stress', async () => {
    report.stress = await runStress(options.seed);
  });
  await writeReport(report);
  return report;
}
async function main() {
  if (process.argv.slice(2).includes('--help')) {
    console.log(
      'Usage: npm run sim:all -- --mode=all|parity|tactics|macro|stress --seasons=20 --runs=10 --seed=2026',
    );
    return;
  }
  const report = await runHarness(parseArgs(process.argv.slice(2)));
  if (hasFailures(report)) process.exitCode = 1;
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  });
}
