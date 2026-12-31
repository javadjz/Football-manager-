import type { StaffDepartment, StaffLevel, StadiumLevel } from '../types/club';
import type { CampTier, TravelTier } from '../types/enums';

export type ClubStars = 1 | 2 | 3 | 4 | 5;
type StarsTable<T> = Readonly<Record<ClubStars, T>>;

export const STAFF_ANNUAL_WAGES: Readonly<Record<StaffLevel, Readonly<Record<StaffDepartment, number>>>> = {
  1: { analyst: 0.15, fitness: 0.15, medical: 0.15, academy: 0.15, scouting: 0.20 },
  2: { analyst: 0.40, fitness: 0.40, medical: 0.40, academy: 0.40, scouting: 0.40 },
  3: { analyst: 0.80, fitness: 0.80, medical: 0.80, academy: 0.80, scouting: 0.80 },
  4: { analyst: 1.60, fitness: 1.60, medical: 1.60, academy: 1.60, scouting: 1.60 },
  5: { analyst: 3, fitness: 3, medical: 3, academy: 3, scouting: 3 },
};
export const STAFF_UPGRADE_COST: Readonly<Record<StaffLevel, number>> = { 1: 0, 2: 1, 3: 3, 4: 7.5, 5: 15 };

export interface StadiumOpexRow {
  capacity: number;
  cumulativeUpgradeCost: number;
  upgradeCost: number;
  annualMaintenance: number;
  baseMatchday: number;
}

export const STADIUM_BASE_ASSET_VALUE = 10;
export const STADIUM_MAINTENANCE_RATE = 0.015;
function row(capacity: number, cumulative: number, prior: number, baseMatchday: number): StadiumOpexRow {
  return {
    capacity,
    cumulativeUpgradeCost: cumulative,
    upgradeCost: cumulative - prior,
    annualMaintenance: Math.round(((STADIUM_BASE_ASSET_VALUE + cumulative) * STADIUM_MAINTENANCE_RATE + 1e-10) * 100) / 100,
    baseMatchday,
  };
}

/** All costs in millions of euros. Upgrade cost is the deposit for the target level. */
export const CLUB_OPEX_CONFIG: Readonly<Record<StadiumLevel, StadiumOpexRow>> = {
  1: row(12500, 0, 0, 0.015),
  2: row(15000, 10, 0, 0.030),
  3: row(20000, 25, 10, 0.060),
  4: row(30000, 60, 25, 0.100),
  5: row(40000, 120, 60, 0.150),
  6: row(50000, 240, 120, 0.210),
  7: row(60000, 480, 240, 0.280),
  8: row(70000, 765, 480, 0.350),
  9: row(80000, 1100, 765, 0.420),
  10: row(90000, 1500, 1100, 0.500),
  11: row(100000, 1985, 1500, 0.580),
};

export const ACADEMY_BASE_ANNUAL: Readonly<Record<StaffLevel, number>> = { 1: 0.05, 2: 0.15, 3: 0.30, 4: 0.50, 5: 0.80 };
export const ACADEMY_PER_PLAYER_ANNUAL: StarsTable<number> = { 1: 0.02, 2: 0.03, 3: 0.04, 4: 0.06, 5: 0.08 };
export const ADMIN_UTILITIES_ANNUAL: StarsTable<number> = { 1: 0.40, 2: 0.90, 3: 2, 4: 4.20, 5: 7.50 };
export const INSURANCE_RATE = 0.015;
export const PAYROLL_TAX_RATE = 0.05;

export const DOMESTIC_AWAY_TRAVEL: StarsTable<number> = { 1: 0.012, 2: 0.020, 3: 0.030, 4: 0.050, 5: 0.070 };
export const UCL_AWAY_TRAVEL: StarsTable<number> = { 1: 0.20, 2: 0.20, 3: 0.25, 4: 0.25, 5: 0.30 };
export const PRESEASON_CAMP: StarsTable<number> = { 1: 0.08, 2: 0.18, 3: 0.30, 4: 0.70, 5: 1.20 };
export const CAMP_TIER_MULTIPLIER: Readonly<Record<CampTier, number>> = { NONE: 0, BASIC: 0.5, STANDARD: 1, PREMIUM: 1.4 };
export const TRAVEL_TIER_MULTIPLIER: Readonly<Record<TravelTier, number>> = { ECONOMY: 0.7, STANDARD: 1, PREMIUM: 1.3 };
export const MEDICAL_REHAB_RANGE = {
  LIGHT_KNOCK: [0, 0], MINOR: [0.005, 0.015], MODERATE: [0.020, 0.060], SEVERE: [0.080, 0.250],
} as const;
export const PRIZE_TEAM_BONUS_RATE = 0.10;
