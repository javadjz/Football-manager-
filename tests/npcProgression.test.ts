import { it, expect } from 'vitest';
import { syntheticWorld } from './syntheticWorld';
import { createRng, hashString } from '@/engine/rng';
import { npcFinanceStaff } from '@/engine/ai/npcFinanceStaff';
import { npcCanSell, targetOvrBand } from '@/engine/ai/npcTransfers';
import { guardOvrDrift, progressPlayer } from '@/engine/ai/seasonProgression';
import { collectSeasonPerformance } from '@/engine/ai/playerProgression';
import { runJuly1Rollover } from '@/engine/rules/rolloverRegenAwards';
import { advanceSeasonDay } from '@/engine/simulationLoop';
import { getSeasonLength } from '@/engine/calendar';
import { LEAGUE_CONFIG } from '@/engine/config/competitions';
import { assertInvariants } from '../tools/sim-harness/invariants';
import { calculateOVR } from '@/engine/math/ovr';
import { SKILL_KEYS } from '@/engine/math/skills';
import { validateSquad } from '@/engine/rules/squadGuards';
import type { WorldState, MatchResult, TeamMatchStats, PlayerMatchLine } from '@/engine/types';
const w = syntheticWorld(),
  rng = createRng(88),
  c = Object.values(w.clubs).find((x) => !x.isPlayerClub)!;
it('freezes debt spending and retains elite players', () => {
  const debt = npcFinanceStaff({ ...c, cash: -1 }, w.players, 500, 40);
  expect([debt.purchasesLocked, debt.upgradesLocked, debt.missionsLocked]).toEqual([true, true, true]);
  const elite = { ...c, reputation: 99 as const };
  const p = structuredClone(w.players[c.squadIds[4]!]!);
  for (const k of SKILL_KEYS) p.skills[k] = 95;
  expect(targetOvrBand(elite)[1]).toBeGreaterThanOrEqual(95);
  expect(npcCanSell(w, elite, p)).toBe(false);
});
it('damps upward and downward drift', () => {
  for (const delta of [-4, 4]) {
    const p = structuredClone(w.players[c.squadIds[4]!]!);
    const base = calculateOVR(p.skills, p.primaryPosition);
    for (const k of SKILL_KEYS) p.skills[k] += delta;
    guardOvrDrift({ ...w, clubs: { [c.id]: { ...c, squadIds: [p.id] } }, players: { [p.id]: p } });
    expect(Math.abs(calculateOVR(p.skills, p.primaryPosition) - base)).toBeLessThanOrEqual(1.5);
  }
});
it('requires 18 natural appearances to unlock', () => {
  const p = structuredClone(w.players[c.squadIds[0]!]!);
  p.age = 22;
  p.generation = 1;
  for (const k of SKILL_KEYS) p.skills[k] = 85;
  const check = (apps: number) =>
    progressPlayer(
      p,
      c,
      { minutes: 1900, naturalApps: apps, averageRating: 7, inheritedPerk: 'gk_wall_reflex' },
      rng.fork('age'),
    ).linePerkId;
  expect(check(17)).toBeNull();
  expect(check(18)).toBe('gk_wall_reflex');
});
it('develops registered players at the July checkpoint using real match XP exactly once', async () => {
  const state = structuredClone(w);
  const club = state.clubs.user!;
  const young = state.players[club.squadIds[4]!]!;
  const veteran = state.players[club.squadIds[5]!]!;
  const academy = state.players[c.academyIds[0]!]!;
  const scout = state.players[state.scoutPoolIds[0]!]!;
  young.age = 18;
  young.potential = 90;
  veteran.age = 35;
  academy.age = 18;
  academy.potential = 90;
  for (const player of [young, veteran, academy]) {
    for (const k of SKILL_KEYS) player.skills[k] = 60;
    state.ovrDriftBaseline[player.id] = 60;
  }
  const team: TeamMatchStats = {
    goals: 0, xG: 0, shots: 0, shotsOnTarget: 0, possession: 50, passes: 0,
    passesCompleted: 0, corners: 0, fouls: 0, yellowCards: 0, redCards: 0, saves: 0,
  };
  const line: PlayerMatchLine = {
    playerId: young.id, clubId: club.id, position: young.primaryPosition, minutesPlayed: 90,
    goals: 0, assists: 0, shots: 0, shotsOnTarget: 0, xG: 0, passes: 0, passesCompleted: 0,
    tackles: 0, saves: 0, yellowCards: 0, redCard: false, rating: 7,
  };
  const league = state.competitions.leagues[club.leagueId]!;
  for (const f of league.fixtures.filter((f) => f.homeClubId === club.id || f.awayClubId === club.id)) {
    league.results[f.id] = {
      fixtureId: f.id, matchSeed: 42, homeScore: 0, awayScore: 0, homeXg: 0, awayXg: 0,
      stats: { home: team, away: team }, playerLines: [line], events: [], ratings: { [young.id]: 7 },
      motmPlayerId: null, revenue: 0, appliedCommands: [], staffNotes: [], isExtraTime: false,
    };
  }
  const stats = collectSeasonPerformance(state);
  expect(stats[young.id]).toEqual({ minutes: 2700, naturalApps: 30, averageRating: 7 });
  const seed = createRng(hashString(state.careerSeed, state.calendar.season, 'rollover'));
  const playerSeed = seed.fork('annual_player_progression').fork(young.id);
  const expected = progressPlayer(young, club, stats[young.id]!, playerSeed);
  expect(expected.skills).not.toEqual(
    progressPlayer(young, club, { minutes: 0, naturalApps: 0, averageRating: 0 }, playerSeed).skills,
  );
  state.calendar.dayIndex = getSeasonLength(state.calendar.utcYear) - 1;
  let saved: WorldState | null = null;
  let checkpoint: WorldState | null = null;
  let developmentWrites = 0;
  let interrupt = true;
  const store = {
    load: async () => saved,
    save: async (_: string, next: WorldState) => {
      saved = next;
      if (next.rolloverState.completedSteps.at(-1) === 'increment_age') {
        checkpoint = next;
        developmentWrites++;
        if (interrupt) throw Error('development checkpoint');
      }
    },
    clear: async () => { saved = null; },
  };
  await expect(advanceSeasonDay(state, rng, { store, autoSkip: true })).rejects.toThrow('development checkpoint');
  const developed = checkpoint! as WorldState;
  expect(developed.players[young.id]!.skills).toEqual(expected.skills);
  expect(calculateOVR(developed.players[young.id]!.skills, young.primaryPosition)).toBeGreaterThan(60);
  expect(calculateOVR(developed.players[veteran.id]!.skills, veteran.primaryPosition)).toBeLessThan(60);
  expect(developed.players[academy.id]!.skills).not.toEqual(academy.skills);
  expect(developed.players[young.id]!.age).toBe(19);
  expect(developed.players[scout.id]).toEqual(scout);
  interrupt = false;
  const resumed = await runJuly1Rollover(state, seed, store);
  expect(developmentWrites).toBe(1);
  expect(resumed.calendar.season).toBe(2);
  expect(resumed.players[young.id]!.age).toBe(19);
  expect(resumed.players[scout.id]).toEqual(scout);
  expect(await runJuly1Rollover(resumed, seed, store)).toBe(resumed);
}, 30000);
it('advances 5890 synthetic fixtures through two consecutive seasons including leap year', async () => {
  const team: TeamMatchStats = {
    goals: 0,
    xG: 0,
    shots: 0,
    shotsOnTarget: 0,
    possession: 50,
    passes: 0,
    passesCompleted: 0,
    corners: 0,
    fouls: 0,
    yellowCards: 0,
    redCards: 0,
    saves: 0,
  };
  let s = w,
    count = 0,
    saved: WorldState | null = null;
  const store = {
    load: async () => saved,
    save: async (_: string, x: WorldState) => {
      saved = x;
    },
    clear: async () => {
      saved = null;
    },
  };
  for (let season = 1; season <= 2; season++) {
    const days = getSeasonLength(s.calendar.utcYear);
    const oldFixtureIds = new Set(
      Object.values(s.competitions.leagues).flatMap((league) => league.fixtures.map((f) => f.id)),
    );
    for (let day = 0; day < days; day++) {
      s = (
        await advanceSeasonDay(s, rng, {
          store,
          autoSkip: true,
          simulate: (f, _, seed): MatchResult => {
            count++;
            return {
              fixtureId: f.id,
              matchSeed: seed,
              homeScore: 1,
              awayScore: 0,
              homeXg: 1,
              awayXg: 0,
              stats: { home: { ...team, goals: 1, xG: 1 }, away: team },
              playerLines: [],
              events: [],
              ratings: {},
              motmPlayerId: null,
              revenue: 0,
              appliedCommands: [],
              staffNotes: [],
              isExtraTime: false,
              penalties: { home: 5, away: 4 },
            };
          },
        })
      ).state;
    }
    expect(count).toBe(2945 * season);
    expect(s.calendar.season).toBe(season + 1);
    expect(s.seasonHistory?.map((entry) => entry.season)).toEqual(
      Array.from({ length: season }, (_, i) => i + 1),
    );
    expect(s.seasonHistory?.at(-1)?.scores).toHaveLength(2945);
    for (const league of Object.values(s.competitions.leagues)) {
      expect(league.season).toBe(season + 1);
      expect(league.fixtures.every((f) => !oldFixtureIds.has(f.id))).toBe(true);
      expect(league.standings.every((row) => row.played === 0)).toBe(true);
      expect(Object.keys(league.results)).toHaveLength(0);
    }
    const ucl = s.competitions.ucl!;
    const previous = s.seasonHistory!.at(-1)!;
    expect(ucl.pots[0]).toContain(previous.uclWinner);
    expect(ucl.pots.flat()).toHaveLength(32);
    for (const config of LEAGUE_CONFIG)
      expect(ucl.pots.flat().filter((id) => s.clubs[id]!.leagueId === config.id)).toHaveLength(
        config.uclBerths,
      );
    assertInvariants(s);
  }
  expect(
    Object.values(s.clubs).every((x) => Number.isFinite(x.cash) && validateSquad(x, s.players).valid),
  ).toBe(true);
  expect(
    Object.values(s.players).every(
      (p) => Number.isFinite(p.staminaNow ?? 100) && Object.values(p.skills).every(Number.isFinite),
    ),
  ).toBe(true);
}, 120000);
