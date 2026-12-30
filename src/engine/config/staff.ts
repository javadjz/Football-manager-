import type { StaffLevel } from '../types/club';
import type { AutoTriageMode } from '../types/enums';

type Levels<T> = Readonly<Record<StaffLevel, T>>;

export interface AnalystLevel {
  adaptSpeedBonus: number;
  tacticalFitBonus: number;
  liveAlerts: number;
  accuracy: number;
}
export interface FitnessLevel {
  drainCut: number;
  halfTimeRecoveryBonus: number;
  extraTimeRecoveryBonus: number;
  slotRecoveryBonus: number;
  declineSlow30Plus: number;
}
export interface MedicalLevel {
  liveInjuryCut: number;
  durationCut: number;
  halfTimeKnockPenalty: number;
  estimateErrorDays: number;
}
export interface AcademyLevel {
  youthNervesShield: number;
  matchXpBonus: number;
  emergencyPenaltyCut: number;
  annualGrowthBonus: number;
}
export interface ScoutingLevel {
  concurrentSlots: number;
  liveOpponentTraitsRevealed: number | 'all';
  potentialError: number;
  freeNotes: readonly [number, number];
}

/** Percentage modifiers are fractional, with cuts represented as negative values. */
export const ANALYST_LEVELS: Levels<AnalystLevel> = {
  1: { adaptSpeedBonus: 0, tacticalFitBonus: 0, liveAlerts: 1, accuracy: 0.62 },
  2: { adaptSpeedBonus: 0.05, tacticalFitBonus: 1, liveAlerts: 2, accuracy: 0.70 },
  3: { adaptSpeedBonus: 0.10, tacticalFitBonus: 2, liveAlerts: 3, accuracy: 0.78 },
  4: { adaptSpeedBonus: 0.18, tacticalFitBonus: 3, liveAlerts: 4, accuracy: 0.86 },
  5: { adaptSpeedBonus: 0.25, tacticalFitBonus: 4, liveAlerts: 5, accuracy: 0.93 },
};
export const FITNESS_LEVELS: Levels<FitnessLevel> = {
  1: { drainCut: 0, halfTimeRecoveryBonus: 0, extraTimeRecoveryBonus: 0, slotRecoveryBonus: 0, declineSlow30Plus: 0 },
  2: { drainCut: -0.03, halfTimeRecoveryBonus: 0.01, extraTimeRecoveryBonus: 0.0075, slotRecoveryBonus: 0.05, declineSlow30Plus: -0.04 },
  3: { drainCut: -0.06, halfTimeRecoveryBonus: 0.02, extraTimeRecoveryBonus: 0.015, slotRecoveryBonus: 0.10, declineSlow30Plus: -0.08 },
  4: { drainCut: -0.09, halfTimeRecoveryBonus: 0.03, extraTimeRecoveryBonus: 0.0225, slotRecoveryBonus: 0.15, declineSlow30Plus: -0.12 },
  5: { drainCut: -0.12, halfTimeRecoveryBonus: 0.04, extraTimeRecoveryBonus: 0.03, slotRecoveryBonus: 0.20, declineSlow30Plus: -0.15 },
};
export const MEDICAL_LEVELS: Levels<MedicalLevel> = {
  1: { liveInjuryCut: 0, durationCut: 0, halfTimeKnockPenalty: -0.10, estimateErrorDays: 5 },
  2: { liveInjuryCut: -0.04, durationCut: -0.06, halfTimeKnockPenalty: -0.085, estimateErrorDays: 4 },
  3: { liveInjuryCut: -0.08, durationCut: -0.12, halfTimeKnockPenalty: -0.07, estimateErrorDays: 3 },
  4: { liveInjuryCut: -0.13, durationCut: -0.18, halfTimeKnockPenalty: -0.055, estimateErrorDays: 2 },
  5: { liveInjuryCut: -0.18, durationCut: -0.25, halfTimeKnockPenalty: -0.04, estimateErrorDays: 1 },
};
export const MAX_MEDICAL_DURATION_CUT = -0.30;
export const ACADEMY_LEVELS: Levels<AcademyLevel> = {
  1: { youthNervesShield: 0, matchXpBonus: 0, emergencyPenaltyCut: 0, annualGrowthBonus: 0 },
  2: { youthNervesShield: -0.20, matchXpBonus: 0.05, emergencyPenaltyCut: -0.12, annualGrowthBonus: 0.04 },
  3: { youthNervesShield: -0.40, matchXpBonus: 0.10, emergencyPenaltyCut: -0.25, annualGrowthBonus: 0.08 },
  4: { youthNervesShield: -0.60, matchXpBonus: 0.15, emergencyPenaltyCut: -0.38, annualGrowthBonus: 0.13 },
  5: { youthNervesShield: -0.75, matchXpBonus: 0.20, emergencyPenaltyCut: -0.50, annualGrowthBonus: 0.18 },
};
export const SCOUTING_LEVELS: Levels<ScoutingLevel> = {
  1: { concurrentSlots: 1, liveOpponentTraitsRevealed: 1, potentialError: 8, freeNotes: [0, 1] },
  2: { concurrentSlots: 2, liveOpponentTraitsRevealed: 3, potentialError: 6, freeNotes: [1, 1] },
  3: { concurrentSlots: 2, liveOpponentTraitsRevealed: 5, potentialError: 5, freeNotes: [2, 2] },
  4: { concurrentSlots: 3, liveOpponentTraitsRevealed: 8, potentialError: 3, freeNotes: [2, 3] },
  5: { concurrentSlots: 4, liveOpponentTraitsRevealed: 'all', potentialError: 2, freeNotes: [3, 3] },
};

export const STAFF_CONFIG = { analyst: ANALYST_LEVELS, fitness: FITNESS_LEVELS, medical: MEDICAL_LEVELS, academy: ACADEMY_LEVELS, scouting: SCOUTING_LEVELS } as const;

export const STAFF_ANTI_SPAM = {
  maxNonCriticalChips: 1, cooldownMinutes: [8, 10], dismissLockMinutes: 20,
} as const;
export const AUTO_TRIAGE_THRESHOLDS: Readonly<Record<AutoTriageMode, number>> = {
  MANUAL: 0, CONSERVATIVE: 0.50, BALANCED: 0.70, RISKY: 1,
};
