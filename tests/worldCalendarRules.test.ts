import { it, expect } from 'vitest';
import { JAN1_PHASES, getDayIndex } from '@/engine/calendar';
import { LEAGUE_CONFIG } from '@/engine/config/competitions';
import { createRng } from '@/engine/rng';
import { initializeWorld, createFictionalPlayer } from '@/engine/rules/worldInit';
import { buildUclPots, drawUclGroups } from '@/engine/rules/uclDraw';
import { computeStandings } from '@/engine/rules/standings';
import { recentlySignedLock, markRecentlySigned, spawnCrisisGoalkeeper } from '@/engine/rules/squadGuards';
import { canLoanPlayer, canMakeBosmanOffer } from '@/engine/rules/transfersLoans';
import {
  applyCard,
  serveSuspension,
  createSubTracker,
  recordSubstitution,
  startExtraTime,
} from '@/engine/rules/disciplineSubs';
import { runJan1Transition, runJuly1Rollover } from '@/engine/rules/rolloverRegenAwards';
import type { WorldState, Club, FinancialAccrual, MatchFixture } from '@/engine/types';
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
        clubId: 'pool',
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
it('maps winter and leap days', () => {
  expect([getDayIndex(2026, 1, 1), getDayIndex(2026, 3, 1), getDayIndex(2027, 3, 1)]).toEqual([
    184, 243, 244,
  ]);
});
it('draws one club per pot for 100 seeds', () => {
  const entrants = LEAGUE_CONFIG.flatMap((l) =>
    Array.from({ length: l.uclBerths }, (_, i) => ({
      clubId: l.id + i,
      leagueId: l.id,
      reputation: 90 - i,
      isLeagueChampion: i === 0,
    })),
  );
  const pots = buildUclPots(entrants, entrants[1]!.clubId);
  expect(pots[0]![0]).toEqual(entrants[1]);
  for (let i = 0; i < 100; i++) {
    const { groups } = drawUclGroups(pots, i);
    expect(new Set(groups.flat().map((x) => x.clubId)).size).toBe(32);
    for (const group of groups) {
      expect(new Set(group.map((x) => x.leagueId)).size).toBe(4);
      group.forEach((p, j) => expect(pots[j]).toContain(p));
    }
  }
});
it('uses mini GD ahead of overall GD', () => {
  const results: Record<string, { homeScore: number; awayScore: number }> = {};
  const fixtures = ['ab3', 'bc3', 'ca1', 'ad1', 'bd2', 'cd9'].map((v): MatchFixture => {
    results[v] = { homeScore: Number(v[2]), awayScore: 0 };
    return {
      id: v,
      competitionId: 'l',
      competitionType: 'league',
      season: 1,
      dayIndex: 1,
      slot: 'A',
      homeClubId: v[0]!,
      awayClubId: v[1]!,
    };
  });
  expect(computeStandings(['a', 'b', 'c', 'd'], fixtures, results, 42).map((r) => r.clubId)).toEqual([
    'a',
    'b',
    'c',
    'd',
  ]);
});
const world = syntheticWorld();
const c = world.clubs.user!,
  p = world.players[c.squadIds[0]!]!;
it('accounts for exactly 6600 unique registrations', () => {
  const all = Object.values(world.clubs);
  const main = all.flatMap((x) => x.squadIds),
    youth = all.flatMap((x) => x.academyIds);
  expect([main.length, youth.length, world.scoutPoolIds.length, world.freeAgentIds.length]).toEqual([
    3300, 1650, 1650, 0,
  ]);
  expect(new Set([...main, ...youth, ...world.scoutPoolIds]).size).toBe(6600);
  expect(Object.keys(world.players)).toHaveLength(6600);
  expect(c.academyIds).toHaveLength(0);
});
it('fills a goalkeeper crisis', () => {
  const short = { ...c, squadIds: c.squadIds.filter((id) => world.players[id]!.primaryPosition !== 'GK') };
  const result = spawnCrisisGoalkeeper({ ...world, clubs: { ...world.clubs, user: short } }, 'user', rng);
  expect(result.state.players[result.spawnedId!]!.primaryPosition).toBe('GK');
});
it('requires more than six months after loan and blocks conflicting deals', () => {
  const player = { ...p, contract: { ...p.contract, expiresJuneYear: 2028 } };
  expect(canLoanPlayer(player, 2026, 0)).toBe(true);
  expect(canLoanPlayer(player, 2026, 184)).toBe(false);
  expect(
    canLoanPlayer({ ...player, contract: { ...player.contract, expiresJuneYear: 2029 } }, 2026, 184),
  ).toBe(true);
  const locked = markRecentlySigned(p, 0);
  expect([recentlySignedLock(locked, 182), recentlySignedLock(locked, 183)]).toEqual([true, false]);
  expect(
    canMakeBosmanOffer(
      { ...p, contract: { ...p.contract, expiresJuneYear: 2027, hasPendingTransfer: true } },
      2026,
      184,
    ),
  ).toBe(false);
});
it('resets only competition yellows after serving', () => {
  let x = p;
  for (let i = 0; i < 5; i++) x = applyCard(x, 'league', 'yellow', rng);
  expect(serveSuspension(x, 'league').discipline?.league).toMatchObject({
    seasonYellows: 5,
    cumulativeYellows: 0,
    suspensionMatches: 0,
  });
  expect(applyCard(p, 'cup', 'second_yellow', rng).discipline?.cup).toMatchObject({
    suspensionMatches: 1,
    cumulativeYellows: 0,
  });
});
it('tracks three windows plus breaks and extra time', () => {
  let t = createSubTracker(['a', 'b', 'c', 'd', 'e', 'f']);
  for (const [i, m] of [45, 50, 50, 60, 70].entries())
    t = recordSubstitution(t, String(i), t.benchIds[i]!, m).tracker;
  expect(t.windows).toBe(3);
  expect(recordSubstitution(t, '5', 'f', 80).ok).toBe(false);
  expect(recordSubstitution(startExtraTime(t), '5', 'f', 100).tracker.windows).toBe(4);
});
it('recycles only after 180 days and runs Jan once', () => {
  const s = {
    ...world,
    calendar: { ...world.calendar, dayIndex: 184 },
    freeAgentIds: ['old', 'new'],
    players: { ...world.players },
    freeAgents: { ...world.freeAgents },
  };
  for (const [i, id] of s.freeAgentIds.entries()) {
    s.players[id] = { ...p, id, rootPlayerId: id, clubId: null };
    s.freeAgents[id] = { playerId: id, releasedSeason: 1, releasedDayIndex: 4 + i };
  }
  const jan = runJan1Transition(s, rng);
  expect(jan.january?.steps).toEqual(JAN1_PHASES);
  expect(jan.freeAgentIds).toEqual(['new']);
  expect(runJan1Transition(jan, rng)).toBe(jan);
});
it('resumes atomic checkpoints with one prize and regen, aging before queue', async () => {
  const youth = Object.values(world.clubs).flatMap((x) => x.academyIds)[0]!;
  const s = {
    ...world,
    players: { ...world.players, [youth]: { ...world.players[youth]!, age: 20 } },
    settlement: { season: 1, grossPrizes: { user: 10 }, retiringIds: [p.id] },
  };
  let saved: WorldState | null = null,
    interrupt = true;
  const store = {
    load: async () => saved,
    clear: async () => {
      saved = null;
    },
    save: async (_: string, next: WorldState) => {
      saved = next;
      if (interrupt && next.rolloverState.completedSteps.includes('retirements')) throw Error('interrupt');
    },
  };
  await expect(runJuly1Rollover(s, rng, store)).rejects.toThrow('interrupt');
  interrupt = false;
  const out = await runJuly1Rollover(s, rng, store);
  expect(out.clubs.user!.cash).toBeCloseTo(c.cash + 9);
  expect(out.academyQueue).toContain(youth);
  expect(out.players[youth]!.age).toBe(21);
  expect(
    Object.values(out.players)
      .filter((x) => x.rootPlayerId === p.rootPlayerId)
      .map((x) => x.generation),
  ).toEqual([1]);
  expect(await runJuly1Rollover(s, rng, store)).toBe(out === saved ? out : saved);
  expect(await runJuly1Rollover(out, rng, store)).toBe(out);
}, 30000);
