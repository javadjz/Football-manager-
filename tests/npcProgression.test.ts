import { it, expect } from 'vitest';
import { syntheticWorld } from './syntheticWorld';
import { createRng } from '@/engine/rng';
import { npcFinanceStaff } from '@/engine/ai/npcFinanceStaff';
import { npcCanSell, targetOvrBand } from '@/engine/ai/npcTransfers';
import { guardOvrDrift, progressPlayer } from '@/engine/ai/seasonProgression';
import { advanceSeasonDay } from '@/engine/simulationLoop';
import { calculateOVR } from '@/engine/math/ovr';
import { SKILL_KEYS } from '@/engine/math/skills';
import { validateSquad } from '@/engine/rules/squadGuards';
import type { WorldState, MatchResult, TeamMatchStats } from '@/engine/types';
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
it('advances all 2945 synthetic fixtures through rollover', async () => {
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
  for (let day = 0; day < 365; day++) {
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
  expect(count).toBe(2945);
  expect(s.calendar.season).toBe(2);
  expect(
    Object.values(s.clubs).every((x) => Number.isFinite(x.cash) && validateSquad(x, s.players).valid),
  ).toBe(true);
  expect(
    Object.values(s.players).every(
      (p) => Number.isFinite(p.staminaNow ?? 100) && Object.values(p.skills).every(Number.isFinite),
    ),
  ).toBe(true);
}, 60000);
