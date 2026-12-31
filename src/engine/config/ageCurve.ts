import type { TrainingMode } from '../types/enums';
import type { SkillCategory } from '../types/player';

export type AgeBand = '16-19' | '20-23' | '24-27' | '28-29' | '30-32' | '33-35' | '36+';
export type AnnualDeltaRange = readonly [number, number];
export interface AgeDeltaRow {
  physicalPace: AnnualDeltaRange;
  technical: AnnualDeltaRange;
  mentalGoalkeeping: AnnualDeltaRange;
}

/** Inclusive annual skill-point deltas before training and staff modifiers. */
export const AGE_CURVE: Readonly<Record<AgeBand, AgeDeltaRow>> = {
  '16-19': { physicalPace: [1, 4], technical: [1, 4], mentalGoalkeeping: [1, 3] },
  '20-23': { physicalPace: [0, 3], technical: [1, 3], mentalGoalkeeping: [1, 3] },
  '24-27': { physicalPace: [-1, 1], technical: [0, 2], mentalGoalkeeping: [0, 2] },
  '28-29': { physicalPace: [-3, -1], technical: [-1, 1], mentalGoalkeeping: [0, 1] },
  '30-32': { physicalPace: [-5, -2], technical: [-3, -1], mentalGoalkeeping: [-2, 0] },
  '33-35': { physicalPace: [-8, -4], technical: [-5, -2], mentalGoalkeeping: [-3, -1] },
  '36+': { physicalPace: [-11, -6], technical: [-7, -4], mentalGoalkeeping: [-5, -2] },
};

export const AGE_CURVE_RULES = { eliteOvr: 95, eliteDeclineAgeMin: 30, eliteDeclineAgeMax: 35, eliteDeclineFactor: 0.5, goalkeeperDeclineDelayYears: 3 } as const;

export function getAgeBand(age: number): AgeBand {
  if (!Number.isFinite(age) || age < 16) throw new RangeError('Age must be at least 16');
  return age <= 19 ? '16-19' : age <= 23 ? '20-23' : age <= 27 ? '24-27' :
    age <= 29 ? '28-29' : age <= 32 ? '30-32' : age <= 35 ? '33-35' : '36+';
}

export function getAnnualSkillDeltaRange(age: number, category: SkillCategory, ovr: number, isGoalkeeper = false): AnnualDeltaRange {
  const physical = category === 'physical' || category === 'pace';
  const mental = category === 'mental' || category === 'goalkeeping';
  const delayedAge = isGoalkeeper && age >= 30 && !physical ? age - AGE_CURVE_RULES.goalkeeperDeclineDelayYears : age;
  const row = AGE_CURVE[getAgeBand(delayedAge)];
  const range = physical ? row.physicalPace : mental ? row.mentalGoalkeeping : row.technical;
  const elite = !physical && ovr >= AGE_CURVE_RULES.eliteOvr && age >= AGE_CURVE_RULES.eliteDeclineAgeMin && age <= AGE_CURVE_RULES.eliteDeclineAgeMax;
  return elite ? [range[0] < 0 ? range[0] * 0.5 : range[0], range[1] < 0 ? range[1] * 0.5 : range[1]] : range;
}

export interface TrainingModeConfig {
  xpMultiplier: AnnualDeltaRange;
  fatigueMultiplier: number;
  injuryRiskMultiplier: number;
}
export const TRAINING_MODE_CONFIG: Readonly<Record<TrainingMode, TrainingModeConfig>> = {
  recovery: { xpMultiplier: [0.85, 0.85], fatigueMultiplier: 0.70, injuryRiskMultiplier: 0.75 },
  balanced: { xpMultiplier: [1, 1], fatigueMultiplier: 1, injuryRiskMultiplier: 1 },
  intense: { xpMultiplier: [1.10, 1.15], fatigueMultiplier: 1.20, injuryRiskMultiplier: 1.15 },
};
export const INDIVIDUAL_FOCUS_XP_BONUS = 0.10;
