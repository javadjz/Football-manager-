export type CalibrationStatus = 'green' | 'warn' | 'fail';
export interface TargetBand {
  target: number;
  green: readonly [number, number];
  warn: readonly [number, number];
}
const range = (
  target: number,
  greenLow: number,
  greenHigh: number,
  warnLow: number,
  warnHigh: number,
): TargetBand => ({ target, green: [greenLow, greenHigh], warn: [warnLow, warnHigh] });
const relative = (target: number, green = 0.1, warn = 0.2) =>
  range(target, target * (1 - green), target * (1 + green), target * (1 - warn), target * (1 + warn));
/** Match totals per 90-minute match; possession is home percent for equal teams. */
export const MATCH_TARGETS = {
  goals: range(2.65, 2.45, 2.85, 2.25, 3.05),
  shots: relative(25),
  shotsOnTarget: relative(8.6),
  bigChances: relative(4),
  xG: relative(2.65),
  homePossession: range(50, 48, 52, 45, 55),
  passes: relative(910),
  crosses: relative(34),
  saves: relative(6),
  fouls: relative(23.5),
  yellowCards: relative(4),
  redCards: relative(0.2, 0.2, 0.4),
  penalties: relative(0.26, 0.2, 0.4),
  corners: relative(10),
  offsides: relative(3.4),
  injuries: relative(0.11, 0.2, 0.4),
} as const;
export type MatchMetric = keyof typeof MATCH_TARGETS;
/** Absolute Tier 1 vs Tier 2 differences; win rate measured in percentage points. */
const tolerance = (limit: number) => range(0, 0, limit, 0, limit * 1.5);
export const PARITY_TARGETS = {
  goals: tolerance(0.08),
  xG: tolerance(0.1),
  yellowCards: tolerance(0.25),
  winRate: tolerance(3),
} as const;
export const TACTICS_TARGETS = {
  maxStyleWinRate: range(50, 0, 56, 0, 58),
  counterSwing: range(7.5, 6, 9, 3, 12),
  fatigueDrop: range(1, 0.01, 100, 0, 100),
} as const;
/** At 20 seasons. Debt and GK are percentages, inflation is a market-value multiple. */
export const MACRO_TARGETS = {
  ovrDrift: range(0, -1.5, 1.5, -2, 2),
  goalkeeperPercent: range(13.75, 12.5, 15, 11.5, 16),
  chronicDebtPercent: range(0, 0, 5, 0, 8),
  inflation: range(1, 0, 2.5, 0, 3),
  fiveStarL11Season: range(17, 12, 22, 10, 24),
} as const;
export function evaluateTarget(value: number, band: TargetBand): CalibrationStatus {
  if (!Number.isFinite(value)) return 'fail';
  if (value >= band.green[0] && value <= band.green[1]) return 'green';
  if (value >= band.warn[0] && value <= band.warn[1]) return 'warn';
  return 'fail';
}
export function evaluateTargets<K extends string>(
  measurements: Record<K, number>,
  targets: Record<K, TargetBand>,
) {
  return (Object.keys(targets) as K[]).map((metric) => ({
    metric,
    value: measurements[metric],
    target: targets[metric].target,
    status: evaluateTarget(measurements[metric], targets[metric]),
  }));
}
