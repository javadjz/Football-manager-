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
import { nextSeasonCompetitions } from '@/engine/rules/seasonSchedule';
import { runJan1Transition, runJuly1Rollover } from '@/engine/rules/rolloverRegenAwards';
import type { WorldState, Club, FinancialAccrual, MatchFixture } from '@/engine/types';
import { syntheticWorld } from './syntheticWorld';
const rng = createRng(42);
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
    players: {
      ...world.players,
      [youth]: {
        ...world.players[youth]!,
        age: 20,
        injury: { severity: 'MINOR' as const, recoveryDayIndex: 370 },
      },
    },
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
  expect(out.seasonHistory).toHaveLength(1);
  expect(out.competitions.ucl?.season).toBe(2);
  expect(out.players[youth]!.age).toBe(21);
  expect(out.players[youth]!.injury?.recoveryDayIndex).toBe(5);
  expect(
    Object.values(out.players)
      .filter((x) => x.rootPlayerId === p.rootPlayerId)
      .map((x) => x.generation),
  ).toEqual([1]);
  expect(await runJuly1Rollover(s, rng, store)).toBe(out === saved ? out : saved);
  expect(await runJuly1Rollover(out, rng, store)).toBe(out);
}, 30000);

it('qualifies the defending UCL holder outside its domestic berth without adding a 33rd club', () => {
  const state = structuredClone(world);
  const old = state.competitions.leagues.ENG_1!;
  const holder = old.standings.at(-1)!.clubId;
  state.competitions.ucl!.winnerClubId = holder;
  const next = nextSeasonCompetitions(state, 2);
  expect(nextSeasonCompetitions(state, 2)).toEqual(next);
  const ucl = next.ucl!;
  const english = ucl.pots.flat().filter((id) => state.clubs[id]!.leagueId === 'ENG_1');
  expect(english.sort()).toEqual([...old.standings.slice(0, 4).map((row) => row.clubId), holder].sort());
  expect(ucl.pots[0][0]).toBe(holder);
  expect(ucl.pots.flat()).toHaveLength(32);
  expect(Object.values(next.leagues).reduce((n, league) => n + league.fixtures.length, 0)).toBe(2678);
  expect(Object.values(next.cups).reduce((n, cup) => n + cup.knockoutPlans.length, 0)).toBe(142);
  expect(ucl.fixtures.length + ucl.knockoutPlans.length).toBe(125);
});
