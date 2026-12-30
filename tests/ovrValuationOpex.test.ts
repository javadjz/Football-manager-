import { describe, expect, it } from 'vitest';
import { OVR_WEIGHTS } from '@/engine/config/ovrWeights';
import { CLUB_OPEX_CONFIG } from '@/engine/config/opex';
import { CUP_PRIZE_POOL, UCL_PRIZE_POOL, UCL_PRIZE_POOL_CAP, SEASON_MATCH_COUNT, LEAGUE_CLUB_COUNT } from '@/engine/config/competitions';
import { calculateEffectiveOVR, calculateOVR, findBestPosition } from '@/engine/math/ovr';
import { calculateMarketValue, type ValuationPlayer } from '@/engine/math/valuation';
import { calculateMonthlyClubOpEx, getSponsorInstallment, spendFromScoutingBudget, calculateMatchdayRevenueAndOps, calculatePrizeWithBonus } from '@/engine/math/opex';
import { orderStadiumUpgrade, cancelStadiumUpgrade, completeStadiumUpgradesOnJuly1, applyDebtModeGuards } from '@/engine/rules/stadiumFinance';
import { SKILL_KEYS } from '@/engine/math/skills';
import type { Club, Player, PlayerSkills, FinancialAccrual, Position } from '@/engine/types';

const uniform = (rating: number): PlayerSkills => Object.fromEntries(SKILL_KEYS.map(key => [key, rating])) as PlayerSkills;

const accrual: FinancialAccrual = {
  income: 0, wages: 0, signingBonuses: 0, transferExpenses: 0, scoutingExpenses: 0,
  staffExpenses: 0, stadiumExpenses: 0, campExpenses: 0, travelExpenses: 0, otherExpenses: 0,
};

function clubFixture(overrides: Partial<Club> = {}): Club {
  return {
    id: 'club', name: 'Test Club', shortName: 'TST', leagueId: 'IRN_1', isPlayerClub: true,
    reputation: 20, colors: { primary: '#000000', secondary: '#ffffff' }, stadiumLevel: 1,
    cash: 30, restrictedScoutingBudget: 1.2, sponsorAnnual: 80, debtSeasons: 0,
    squadIds: ['active', 'loan-out'], academyIds: ['a1', 'a2'],
    staffLevels: { analyst: 1, fitness: 1, medical: 1, academy: 1, scouting: 1 },
    staffSettings: { autoTriageMode: 'MANUAL', adviceEnabled: { analyst: true, fitness: true, medical: true, academy: true, scouting: true } },
    activeScoutMissions: [], opexPolicies: { preSeasonCampTier: 'PREMIUM', travelTier: 'PREMIUM' },
    currentMonthAccrued: { ...accrual }, monthlyLedger: [],
    seasonalLedgerSummary: { ...accrual, season: 1, openingCash: 30, closingCash: 30 },
    teamRoles: { captain: null, viceCaptain: null, penaltyTaker: null, freeKickTaker: null, cornerLeftTaker: null, cornerRightTaker: null },
    trainingMode: 'BALANCED', individualFocusMap: {}, ...overrides,
  };
}

function playerFixture(id: string, wage: number, loan?: Player['contract']['loan']): Player {
  return {
    id, name: id, clubId: 'club', nationality: 'IRN', age: 25, primaryPosition: 'CM',
    secondaryPositions: [], skills: uniform(75), potential: 80, preferredFoot: 'right', weakFootStars: 3,
    contract: { wage, expiresJuneYear: 2030, signingBonus: 0, isOnFarewellContract: false, hasPendingTransfer: false, loan },
    portrait: { portraitType: 'fictional', isPortraitRevealed: false, regionBucket: 'IRN_WEST_ASIA' },
    rootPlayerId: id, generation: 0, originClubId: 'club', hasGoldenBootBoost: false,
    hasBallonDorBoost: false, isTemporaryMatchPlayer: false, linePerkId: null, playerTraits: [], hiddenModifiers: {},
  };
}

describe('OVR', () => {
  it('has exactly 11 rows with 8 weights summing to 100', () => {
    const rows = Object.values(OVR_WEIGHTS);
    expect(rows).toHaveLength(11);
    for (const row of rows) {
      expect(row).toHaveLength(8);
      expect(row.reduce<number>((sum, value) => sum + value, 0)).toBe(100);
    }
  });
  it('applies primary, secondary, same-line, other-line and goalkeeper penalties', () => {
    const p = { skills: uniform(80), primaryPosition: 'CM' as const, secondaryPositions: ['CAM' as const] };
    expect(calculateEffectiveOVR(p, 'CM')).toEqual({ ovr: 80, penalty: 0, linePerkEligible: true });
    expect(calculateEffectiveOVR(p, 'CAM')).toEqual({ ovr: 78, penalty: 0.03, linePerkEligible: true });
    expect(calculateEffectiveOVR(p, 'CDM')).toEqual({ ovr: 74, penalty: 0.08, linePerkEligible: true });
    expect(calculateEffectiveOVR(p, 'ST')).toEqual({ ovr: 68, penalty: 0.15, linePerkEligible: false });
    expect(calculateEffectiveOVR(p, 'GK')).toEqual({ ovr: 60, penalty: 0.25, linePerkEligible: false });
    expect(calculateEffectiveOVR({ ...p, primaryPosition: 'GK' }, 'ST').penalty).toBe(0.25);
    expect(calculateOVR(uniform(120), 'ST')).toBe(99);
    expect(findBestPosition(uniform(1)).score).toBe(1);
  });
});

describe('valuation exact economy checks', () => {
  const cases: readonly [number, number, number, Position, number, number][] = [
    [25, 85, 85, 'CM', 3, 40.00], [16, 62, 88, 'CM', 3, 1.10],
    [18, 75, 90, 'ST', 4, 12.25], [20, 86, 94, 'LW', 4, 83.20],
    [25, 70, 72, 'GK', 2, 1.55], [29, 85, 85, 'CB', 0.5, 9.70],
    [33, 88, 88, 'ST', 1, 16.20],
  ];
  it.each(cases)('age %i OVR %i potential %i %s contract %s = %s', (age, ovr, potential, position, contractYearsRemaining, expected) => {
    const p: ValuationPlayer = { age, ovr, potential, position, contractYearsRemaining };
    expect(calculateMarketValue(p)).toBe(expected);
  });
});

describe('club finances', () => {
  it('splits all annual operating expenses into twelve installments and handles loans', () => {
    const club = clubFixture();
    const players = {
      active: playerFixture('active', 12),
      'loan-out': playerFixture('loan-out', 24, { fromClubId: 'club', toClubId: 'other', returnSeason: 2, returnSlot: 'A' }),
      'loan-in': playerFixture('loan-in', 6, { fromClubId: 'other', toClubId: 'club', returnSeason: 2, returnSlot: 'A' }),
    };
    const monthly = calculateMonthlyClubOpEx(club, players);
    expect(monthly.playerWages).toBeCloseTo(18 / 12);
    expect(monthly.totalStaffWages).toBeCloseTo(0.8 / 12);
    expect(monthly.stadiumMaintenance).toBeCloseTo(0.15 / 12);
    expect(monthly.academyBase).toBeCloseTo(0.05 / 12);
    expect(monthly.academyPlayers).toBeCloseTo(0.04 / 12);
    expect(monthly.adminUtilities).toBeCloseTo(0.4 / 12);
    expect(monthly.insurance).toBeCloseTo(18 * 0.015 / 12);
    expect(monthly.payrollTax).toBeCloseTo(18.8 * 0.05 / 12);
    expect(monthly.total * 12).toBeCloseTo(18 + 0.8 + 0.15 + 0.05 + 0.04 + 0.4 + 0.27 + 0.94);
  });
  it('hits stadium maintenance targets', () => {
    expect(Object.keys(CLUB_OPEX_CONFIG)).toHaveLength(11);
    expect(CLUB_OPEX_CONFIG[1].annualMaintenance).toBe(0.15);
    expect(CLUB_OPEX_CONFIG[8].annualMaintenance).toBe(11.63);
    expect(CLUB_OPEX_CONFIG[11].annualMaintenance).toBe(29.93);
  });
  it('pays sponsor 50/25/25 and pays no other month', () => {
    expect([7, 11, 3].map(month => getSponsorInstallment(80, month))).toEqual([40, 20, 20]);
    expect(getSponsorInstallment(80, 8)).toBe(0);
  });
  it('spends restricted scouting funds before cash without transferring a balance', () => {
    const club = clubFixture();
    const first = spendFromScoutingBudget(club, 0.5);
    expect(first.club.cash).toBe(30);
    expect(first.club.restrictedScoutingBudget).toBeCloseTo(0.7);
    const second = spendFromScoutingBudget(first.club, 1);
    expect(second.club.restrictedScoutingBudget).toBe(0);
    expect(second.club.cash).toBeCloseTo(29.7);
    const rejected = spendFromScoutingBudget(club, 100);
    expect(rejected.success).toBe(false);
    expect(rejected.club).toBe(club);
    expect(club.restrictedScoutingBudget).toBe(1.2);
  });
  it('reconciles domestic cup and UCL prizes and season totals', () => {
    expect(CUP_PRIZE_POOL).toBe(295);
    expect(UCL_PRIZE_POOL).toBe(1034);
    expect(UCL_PRIZE_POOL).toBe(UCL_PRIZE_POOL_CAP);
    expect(SEASON_MATCH_COUNT).toBe(2945);
    expect(LEAGUE_CLUB_COUNT).toBe(150);
  });
  it('splits neutral match revenue and awards ten percent prize bonus', () => {
    const club = clubFixture();
    const normal = calculateMatchdayRevenueAndOps(club, 1, 5, 1, 1, false);
    const neutral = calculateMatchdayRevenueAndOps(club, 1, 5, 1, 1, true);
    expect(normal.attendanceRate).toBe(0.98);
    expect(neutral.revenue).toBe(normal.revenue / 2);
    expect(normal.ops).toBeCloseTo(0.015 * (0.6 + 0.4 * 0.98));
    expect(calculatePrizeWithBonus(100)).toEqual({ grossPrize: 100, teamBonus: 10, net: 90 });
  });
  it('limits stadium orders, refunds only before cutoff and applies debt guards', () => {
    const club = clubFixture();
    const order = orderStadiumUpgrade(club, 50);
    expect(order.ok).toBe(true);
    if (!order.ok) throw new Error('Expected successful order');
    expect(order.club.cash).toBe(20);
    expect(orderStadiumUpgrade(order.club, 60).ok).toBe(false);
    expect(cancelStadiumUpgrade(order.club, 184).ok).toBe(false);
    const cancellation = cancelStadiumUpgrade(order.club, 183);
    expect(cancellation.ok).toBe(true);
    expect(cancellation.club.cash).toBe(28.5);
    expect(completeStadiumUpgradesOnJuly1(order.club).stadiumLevel).toBe(2);
    const debt = clubFixture({ cash: -1, staffLevels: { analyst: 2, fitness: 1, medical: 1, academy: 1, scouting: 1 } });
    expect(orderStadiumUpgrade(debt, 0).ok).toBe(false);
    const guarded = applyDebtModeGuards(debt);
    expect(guarded.purchasesLocked && guarded.upgradesLocked).toBe(true);
    expect(guarded.club.opexPolicies).toEqual({ preSeasonCampTier: 'BASIC', travelTier: 'ECONOMY' });
    expect(guarded.manualStaffDowngradeAvailable).toEqual(['analyst']);
  });
});
