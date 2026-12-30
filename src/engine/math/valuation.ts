import type { Position } from '../types/enums';
import { clampSkill } from './skills';

type Anchor = readonly [number, number];
const VALUE_ANCHORS = [
  [60, 0.40], [65, 0.90], [70, 2.20], [75, 6], [80, 16],
  [85, 40], [90, 85], [94, 135], [99, 200],
] as const satisfies readonly Anchor[];
const WAGE_ANCHORS = [
  [60, 0.08], [65, 0.15], [70, 0.30], [75, 0.80], [80, 2],
  [85, 4.5], [90, 8.5], [94, 13.5], [99, 18],
] as const satisfies readonly Anchor[];
const CONTRACT_ANCHORS = [[0.5, 0.30], [1, 0.55], [2, 0.85], [3, 1], [4, 1.15], [5, 1.25]] as const;

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) throw new RangeError('Value must be finite');
  return Math.min(max, Math.max(min, value));
}

function interpolate(x: number, anchors: readonly [Anchor, ...Anchor[]]): number {
  let previous = anchors[0];
  if (x <= previous[0]) return previous[1];
  for (const next of anchors.slice(1)) {
    if (x <= next[0]) return previous[1] + (next[1] - previous[1]) * (x - previous[0]) / (next[0] - previous[0]);
    previous = next;
  }
  return previous[1];
}

export function roundTo(step: number, value: number): number {
  if (!Number.isFinite(step) || step <= 0 || !Number.isFinite(value)) throw new RangeError('Invalid rounding inputs');
  return Number((Math.round(value / step) * step).toFixed(10));
}

export function baseValue(ovr: number): number {
  return interpolate(clampSkill(ovr), VALUE_ANCHORS);
}

export function estimateAnnualWage(ovr: number): number {
  return interpolate(clampSkill(ovr), WAGE_ANCHORS);
}

export interface ValuationPlayer {
  age: number;
  ovr: number;
  potential: number;
  contractYearsRemaining: number;
  position: Position;
}

const POSITION_MULTIPLIER: Readonly<Record<Position, number>> = {
  GK: 0.80, CB: 0.90, LB: 0.90, RB: 0.90, LWB: 0.95, RWB: 0.95,
  CDM: 0.95, CM: 1, LM: 1, RM: 1, CAM: 1.05, LW: 1.05, RW: 1.05, CF: 1.10, ST: 1.10,
};

function ageMultiplier(age: number, ovr: number): number {
  if (age <= 18) return 0.85;
  if (age <= 21) return 0.95;
  if (age <= 23) return 1.05;
  if (age <= 27) return 1;
  if (age <= 29) return 0.90;
  if (age <= 31) return 0.72;
  if (age <= 32) return 0.55;
  if (age <= 33) return 0.40;
  if (age <= 34) return 0.28;
  return ovr >= 95 ? 0.30 : 0.18;
}

export function calculateMarketValue(p: ValuationPlayer, formMult = 1): number {
  const age = clamp(p.age, 0, 150);
  const ovr = clampSkill(p.ovr);
  const pot = clampSkill(p.potential);
  const fAge = age <= 20 ? 1 : age <= 23 ? 0.75 : 0.40;
  const potentialMultiplier = age <= 26 ? 1 + Math.min(1.20, Math.max(0, pot - ovr) * 0.06 * fAge) : 1;
  const contract = interpolate(clamp(p.contractYearsRemaining, 0, 5), CONTRACT_ANCHORS);
  return roundTo(0.05, clamp(baseValue(ovr) * ageMultiplier(age, ovr) * potentialMultiplier *
    contract * POSITION_MULTIPLIER[p.position] * clamp(formMult, 0.90, 1.15), 0.10, 260));
}

export interface AskingPriceOptions {
  status?: 'listed' | 'normal' | 'key';
  keyMultiplier?: number;
  rival?: boolean;
  sellerDebt?: boolean;
  debtMultiplier?: number;
  youth?: boolean;
  appearances?: number;
  youthMultiplier?: number;
  freeAgent?: boolean;
  bosman?: boolean;
  farewell?: boolean;
}

export function calculateAskingPrice(mv: number, opts: AskingPriceOptions = {}): number {
  if (opts.freeAgent || opts.bosman || opts.farewell) return 0;
  let multiplier = opts.status === 'listed' ? 0.85 :
    opts.status === 'key' ? clamp(opts.keyMultiplier ?? 1.30, 1.20, 1.40) : 1;
  if (opts.rival) multiplier += 0.15;
  if (opts.sellerDebt) multiplier *= clamp(opts.debtMultiplier ?? 0.80, 0.75, 0.85);
  if (opts.youth && (opts.appearances ?? 0) < 10) multiplier *= clamp(opts.youthMultiplier ?? 0.825, 0.80, 0.85);
  return roundTo(0.05, clamp(mv, 0, 260) * multiplier);
}

export type SigningBonusKind = 'renewal' | 'transfer' | 'bosman';
export function signingBonus(annualWage: number, kind: SigningBonusKind): number {
  return clamp(annualWage, 0, Number.MAX_VALUE) * ({ renewal: 0.10, transfer: 0.12, bosman: 0.15 } as const)[kind];
}
export function severanceFee(remainingAnnualWages: number): number {
  return clamp(remainingAnnualWages, 0, Number.MAX_VALUE) * 0.50;
}
