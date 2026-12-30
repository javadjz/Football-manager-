import { LEAGUE_CONFIG } from '@/engine/config/competitions';
import { createRng } from '@/engine/rng';
import { initializeWorld, createFictionalPlayer } from '@/engine/rules/worldInit';
import type { Club, FinancialAccrual } from '@/engine/types';
const accrual: FinancialAccrual = {
  income: 0,
  wages: 0,
  signingBonuses: 0,
  transferExpenses: 0,
  scoutingExpenses: 0,
  staffExpenses: 0,
  stadiumExpenses: 0,
  campExpenses: 0,
  travelExpenses: 0,
  otherExpenses: 0,
};

function clubFixture(overrides: Partial<Club> = {}): Club {
  return {
    id: 'club',
    name: 'Test Club',
    shortName: 'TST',
    leagueId: 'IRN_1',
    isPlayerClub: true,
    reputation: 20,
    colors: { primary: '#000000', secondary: '#ffffff' },
    stadiumLevel: 1,
    cash: 30,
    restrictedScoutingBudget: 1.2,
    sponsorAnnual: 80,
    debtSeasons: 0,
    squadIds: ['active', 'loan-out'],
    academyIds: ['a1', 'a2'],
    staffLevels: { analyst: 1, fitness: 1, medical: 1, academy: 1, scouting: 1 },
    staffSettings: {
      autoTriageMode: 'MANUAL',
      adviceEnabled: { analyst: true, fitness: true, medical: true, academy: true, scouting: true },
    },
    activeScoutMissions: [],
    opexPolicies: { preSeasonCampTier: 'PREMIUM', travelTier: 'PREMIUM' },
    currentMonthAccrued: { ...accrual },
    monthlyLedger: [],
    seasonalLedgerSummary: { ...accrual, season: 1, openingCash: 30, closingCash: 30 },
    teamRoles: {
      captain: null,
      viceCaptain: null,
      penaltyTaker: null,
      freeKickTaker: null,
      cornerLeftTaker: null,
      cornerRightTaker: null,
    },
    trainingMode: 'balanced',
    individualFocusMap: {},
    ...overrides,
  };
}

const rng = createRng(42);
export function syntheticWorld() {
  const clubs = LEAGUE_CONFIG.flatMap((l) =>
    Array.from({ length: l.clubCount }, (_, i) =>
      clubFixture({ id: l.id + '-' + i, leagueId: l.id, reputation: (20 + i) as Club['reputation'] }),
    ),
  );
  const scoutCountries = Array.from({ length: 50 }, (_, i) => ({
    countryId: 'C' + i,
    regionBucket: 'EAST_ASIA' as const,
    scoutedPlayerIds: [],
    lastScoutedDayIndex: null,
  }));
  const scoutPool = Array.from({ length: 1650 }, (_, i) =>
    createFictionalPlayer(
      {
        id: 's' + i,
        clubId: clubs[i % clubs.length]!.id,
        nationality: 'C' + (i % 50),
        regionBucket: 'EAST_ASIA',
        position: 'CM',
        age: 16,
        rating: 55,
        startYear: 2026,
      },
      rng.fork(i),
    ),
  );
  return initializeWorld(
    { clubs, players: [], scoutCountries, scoutPool },
    {
      careerSeed: 42,
      startYear: 2026,
      saveVersion: 1,
      dataSeason: 2026,
      playerClub: { id: 'user', name: 'User', shortName: 'USR', colors: clubs[0]!.colors, leagueId: 'IRN_1' },
    },
  );
}
