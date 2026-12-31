import {
  ACADEMY_BASE_ANNUAL, ACADEMY_PER_PLAYER_ANNUAL, ADMIN_UTILITIES_ANNUAL,
  CAMP_TIER_MULTIPLIER, CLUB_OPEX_CONFIG, DOMESTIC_AWAY_TRAVEL, INSURANCE_RATE,
  MEDICAL_REHAB_RANGE, PAYROLL_TAX_RATE, PRESEASON_CAMP, PRIZE_TEAM_BONUS_RATE,
  STAFF_ANNUAL_WAGES, TRAVEL_TIER_MULTIPLIER, UCL_AWAY_TRAVEL, type ClubStars,
} from '../config/opex';
import { REPUTATION_STAR_BANDS, SPONSOR_INSTALLMENTS } from '../config/competitions';
import type { Club, StaffDepartment, StadiumLevel } from '../types/club';
import type { CampTier, CompetitionType, InjurySeverity, TravelTier } from '../types/enums';
import type { Player } from '../types/player';

function nonnegative(value: number): number {
  if (!Number.isFinite(value) || value < 0) throw new RangeError('Expected a finite nonnegative amount');
  return value;
}

/** Nearest supported capacity; equidistant capacities choose the larger stadium. */
export function getStadiumLevelForCapacity(realCapacity: number): StadiumLevel {
  if (!Number.isSafeInteger(realCapacity) || realCapacity <= 0) {
    throw new RangeError('Stadium capacity must be a positive integer');
  }
  let best: StadiumLevel = 1;
  for (const level of [2, 3, 4, 5, 6, 7, 8, 9, 10, 11] as const) {
    if (Math.abs(CLUB_OPEX_CONFIG[level].capacity - realCapacity) <=
        Math.abs(CLUB_OPEX_CONFIG[best].capacity - realCapacity)) best = level;
  }
  return best;
}

export function getClubStars(rep: number): ClubStars {
  if (!Number.isFinite(rep)) throw new RangeError('Reputation must be finite');
  const value = Math.min(100, Math.max(1, rep));
  for (const stars of [1, 2, 3, 4, 5] as const) {
    if (value <= REPUTATION_STAR_BANDS[stars][1]) return stars;
  }
  return 5;
}

export interface MonthlyClubOpEx {
  playerWages: number;
  staffWages: Record<StaffDepartment, number>;
  totalStaffWages: number;
  stadiumMaintenance: number;
  academyBase: number;
  academyPlayers: number;
  adminUtilities: number;
  insurance: number;
  payrollTax: number;
  total: number;
}

/** All items are monthly €M, without rounding away fractional monthly costs. */
export function calculateMonthlyClubOpEx(club: Club, playersMap: Readonly<Record<string, Player>>): MonthlyClubOpEx {
  const activeIds = new Set(club.squadIds);
  for (const player of Object.values(playersMap)) {
    if (player.contract.loan?.toClubId === club.id) activeIds.add(player.id);
  }
  let annualPlayerWages = 0;
  for (const id of activeIds) {
    const player = playersMap[id];
    if (!player) throw new Error('Missing squad player: ' + id);
    if (player.contract.loan && player.contract.loan.toClubId !== club.id) continue;
    annualPlayerWages += nonnegative(player.contract.wage);
  }

  const stars = getClubStars(club.reputation);
  const departments = ['analyst', 'fitness', 'medical', 'academy', 'scouting'] as const;
  const staffWages = Object.fromEntries(departments.map(dept =>
    [dept, STAFF_ANNUAL_WAGES[club.staffLevels[dept]][dept] / 12])) as Record<StaffDepartment, number>;
  const totalStaffWages = Object.values(staffWages).reduce((sum, wage) => sum + wage, 0);
  const playerWages = annualPlayerWages / 12;
  const stadiumMaintenance = CLUB_OPEX_CONFIG[club.stadiumLevel].annualMaintenance / 12;
  const academyBase = ACADEMY_BASE_ANNUAL[club.staffLevels.academy] / 12;
  const academyPlayers = ACADEMY_PER_PLAYER_ANNUAL[stars] * new Set(club.academyIds).size / 12;
  const adminUtilities = ADMIN_UTILITIES_ANNUAL[stars] / 12;
  const insurance = playerWages * INSURANCE_RATE;
  const payrollTax = (playerWages + totalStaffWages) * PAYROLL_TAX_RATE;
  const total = playerWages + totalStaffWages + stadiumMaintenance + academyBase + academyPlayers + adminUtilities + insurance + payrollTax;
  return { playerWages, staffWages, totalStaffWages, stadiumMaintenance, academyBase, academyPlayers, adminUtilities, insurance, payrollTax, total };
}

export interface MatchdayFinance {
  ticketPrice: number;
  attendanceRate: number;
  attendance: number;
  grossRevenue: number;
  revenue: number;
  ops: number;
}

export function calculateMatchdayRevenueAndOps(
  club: Pick<Club, 'reputation'>, stadiumLvl: StadiumLevel, matchTierBonus: number,
  standingFactor: number, opponentRepFactor: number, isNeutralFinal: boolean,
): MatchdayFinance {
  for (const value of [matchTierBonus, standingFactor, opponentRepFactor]) {
    if (!Number.isFinite(value)) throw new RangeError('Matchday factors must be finite');
  }
  const row = CLUB_OPEX_CONFIG[stadiumLvl];
  const ticketPrice = Math.round(12 + 0.28 * club.reputation + matchTierBonus);
  const attendanceRate = Math.min(0.98, Math.max(0.50, standingFactor * opponentRepFactor));
  const attendance = Math.round(row.capacity * attendanceRate);
  const grossRevenue = attendance * ticketPrice / 1_000_000;
  return {
    ticketPrice, attendanceRate, attendance, grossRevenue,
    revenue: grossRevenue * (isNeutralFinal ? 0.5 : 1),
    ops: row.baseMatchday * (0.6 + 0.4 * attendanceRate),
  };
}

export function calculateTravelCost(stars: ClubStars, tier: TravelTier, competition: CompetitionType = 'league', isAway = true): number {
  if (!isAway) return 0;
  return (competition === 'ucl' ? UCL_AWAY_TRAVEL[stars] : DOMESTIC_AWAY_TRAVEL[stars]) * TRAVEL_TIER_MULTIPLIER[tier];
}

export function calculateCampCost(stars: ClubStars, tier: CampTier): number {
  return PRESEASON_CAMP[stars] * CAMP_TIER_MULTIPLIER[tier];
}

export function calculateMedicalRehabCost(stars: ClubStars, severity: InjurySeverity): number {
  const [min, max] = MEDICAL_REHAB_RANGE[severity];
  return min + (max - min) * (stars - 1) / 4;
}

export function calculatePrizeWithBonus(grossPrize: number): { grossPrize: number; teamBonus: number; net: number } {
  const gross = nonnegative(grossPrize);
  const teamBonus = gross * PRIZE_TEAM_BONUS_RATE;
  return { grossPrize: gross, teamBonus, net: gross - teamBonus };
}

export interface ScoutingSpendResult {
  club: Club;
  success: boolean;
  paidFromRestricted: number;
  paidFromCash: number;
}

/** Atomic pure update: unused restricted money stays restricted. */
export function spendFromScoutingBudget(club: Club, cost: number): ScoutingSpendResult {
  nonnegative(cost);
  const restricted = nonnegative(club.restrictedScoutingBudget);
  const paidFromRestricted = Math.min(restricted, cost);
  const paidFromCash = cost - paidFromRestricted;
  if (paidFromCash > Math.max(0, club.cash)) return { club, success: false, paidFromRestricted: 0, paidFromCash: 0 };
  return {
    club: { ...club, restrictedScoutingBudget: restricted - paidFromRestricted, cash: club.cash - paidFromCash },
    success: true, paidFromRestricted, paidFromCash,
  };
}

export function getSponsorInstallment(annual: number, month: number): number {
  nonnegative(annual);
  if (month === 7 || month === 11 || month === 3) return annual * SPONSOR_INSTALLMENTS[month];
  return 0;
}
