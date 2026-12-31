import { createScenarioWorld } from '../scenarioWorld';
import { InMemoryStore, SimulatedCrash } from '../inMemoryStore';
import { MetricsCollector, type SeasonMetrics } from '../metricsCollector';
import { MACRO_TARGETS, evaluateTargets } from '../calibrationTargets';
import { assertInvariants } from '../invariants';
import { advanceSeasonDay } from '../../../src/engine/simulationLoop';
import { createRng, hashString } from '../../../src/engine/rng';
import { SEASON_MATCH_COUNT } from '../../../src/engine/config/competitions';
import { calculateMonthlyClubOpEx } from '../../../src/engine/math/opex';
import { spawnCrisisGoalkeeper, countSquadGoalkeepers } from '../../../src/engine/rules/squadGuards';
import {
  startScoutMission,
  downgradeStaffLevel,
  discoverScoutTalent,
  SCOUT_MISSION_COST,
} from '../../../src/engine/rules/scoutingAcademy';
import { runJuly1Rollover } from '../../../src/engine/rules/rolloverRegenAwards';
import { getSeasonLength } from '../../../src/engine/calendar';
import type { WorldState, LeagueId } from '../../../src/engine/types';

interface RunReport {
  seed: number;
  requestedSeasons: number;
  completedSeasons: number;
  matches: number;
  expectedMatches: number;
  rows: SeasonMetrics[];
  error?: string;
  softChecks: ReturnType<typeof evaluateTargets<keyof typeof MACRO_TARGETS>> | [];
}
function requireCheck(v: unknown, message: string): asserts v {
  if (!v) throw Error(message);
}
function collect(state: WorldState, collector: MetricsCollector, seen: Set<string>) {
  const comps = [
    ...Object.values(state.competitions.leagues),
    ...Object.values(state.competitions.cups),
    ...(state.competitions.ucl ? [state.competitions.ucl] : []),
  ];
  for (const comp of comps)
    for (const r of Object.values(comp.results)) {
      const key = comp.season + ':' + r.fixtureId;
      if (!seen.has(key)) {
        seen.add(key);
        collector.match.add(r, false);
      }
    }
}
export async function runMacro(
  seed = 2026,
  runs = 10,
  seasons = 20,
  onProgress?: (text: string) => void,
): Promise<RunReport[]> {
  const reports: RunReport[] = [];
  for (let run = 0; run < runs; run++) {
    const runSeed = hashString(seed, 'macro', run),
      store = new InMemoryStore<WorldState>(),
      rng = createRng(runSeed);
    let state = createScenarioWorld(runSeed);
    const collector = new MetricsCollector(runSeed, state),
      seen = new Set<string>(),
      rows: SeasonMetrics[] = [];
    let error: string | undefined;
    try {
      assertInvariants(state);
      for (let season = 1; season <= seasons; season++) {
        requireCheck(state.calendar.season === season, 'Unexpected season ' + state.calendar.season);
        // Start each season with a complete league schedule; do not silently count empty seasons.
        const leagueFixtures = Object.values(state.competitions.leagues)
          .filter((l) => l.season === season)
          .flatMap((l) => l.fixtures);
        requireCheck(leagueFixtures.length > 0, 'Missing fixtures for season ' + season);
        const days = getSeasonLength(state.calendar.utcYear);
        for (let d = 0; d < days; d++) {
          const previous = state;
          state = (await advanceSeasonDay(state, rng, { store, slot: 'career', autoSkip: true })).state;
          collect(state, collector, seen);
          collector.observe(state);
          assertInvariants(state, previous);
        }
        const row = collector.finishSeason(state, season);
        rows.push(row);
        requireCheck(
          row.matches === SEASON_MATCH_COUNT,
          'Season ' + season + ' completed ' + row.matches + ' of ' + SEASON_MATCH_COUNT + ' fixtures',
        );
        onProgress?.('Run ' + (run + 1) + ' season ' + season + ' complete');
      }
    } catch (e) {
      error =
        'S' +
        state.calendar.season +
        ' day ' +
        state.calendar.dayIndex +
        ': ' +
        (e instanceof Error ? e.message : String(e));
      onProgress?.('Run ' + (run + 1) + ' failed: ' + error.slice(0, 200));
    }
    const last = rows.at(-1),
      softChecks = last
        ? evaluateTargets(
            {
              ovrDrift: last.ovrDrift,
              goalkeeperPercent: last.goalkeeperPercent,
              chronicDebtPercent: last.chronicDebtPercent,
              inflation: last.inflation,
              fiveStarL11Season: last.fiveStarL11Season ?? Number.NaN,
            },
            MACRO_TARGETS,
          )
        : [];
    reports.push({
      seed: runSeed,
      requestedSeasons: seasons,
      completedSeasons: rows.filter((r) => r.matches === SEASON_MATCH_COUNT).length,
      matches: seen.size,
      expectedMatches: seasons * SEASON_MATCH_COUNT,
      rows,
      error,
      softChecks,
    });
  }
  return reports;
}
export interface StressResult {
  name: string;
  passed: boolean;
  detail: string;
}
export async function runStress(seed = 2026): Promise<StressResult[]> {
  const results: StressResult[] = [];
  const test = async (name: string, fn: () => string | Promise<string>) => {
    try {
      results.push({ name, passed: true, detail: await fn() });
    } catch (e) {
      results.push({ name, passed: false, detail: e instanceof Error ? e.message : String(e) });
    }
  };
  const finance = async (league: LeagueId, days: number, forceL1: boolean) => {
    let state = createScenarioWorld(seed, league),
      club = state.clubs[state.playerClubId]!;
    if (forceL1) {
      club.stadiumLevel = 1;
      club.staffLevels = { analyst: 1, fitness: 1, medical: 1, academy: 1, scouting: 1 };
      club.cash = 3 * calculateMonthlyClubOpEx(club, state.players).total;
    }
    const opening = club.cash,
      store = new InMemoryStore<WorldState>(),
      rng = createRng(seed);
    for (let d = 0; d < days; d++) {
      state = (await advanceSeasonDay(state, rng, { store, slot: 'stress', autoSkip: true })).state;
      assertInvariants(state);
    }
    club = state.clubs[state.playerClubId]!;
    requireCheck(club.cash >= 0, 'Club finished in debt: ' + club.cash.toFixed(3));
    return 'Opening €' + opening.toFixed(3) + 'M, closing €' + club.cash.toFixed(3) + 'M';
  };
  await test('IRN_1 stadium/staff L1 season survival', () => finance('IRN_1', 365, true));
  await test('ENG_1 weakest club July/August cashflow', () => finance('ENG_1', 62, false));
  await test('Debt and GK shortage emergency spawn', () => {
    const state = createScenarioWorld(seed),
      club = state.clubs[state.playerClubId]!;
    club.cash = -1;
    club.debtSeasons = 2;
    const id = club.squadIds.find((id) => state.players[id]?.primaryPosition === 'GK')!;
    club.squadIds = club.squadIds.filter((x) => x !== id);
    delete state.players[id];
    const r = spawnCrisisGoalkeeper(state, club.id, createRng(seed));
    requireCheck(
      r.spawnedId && countSquadGoalkeepers(r.state.clubs[club.id]!, r.state.players) === 3,
      'Emergency GK missing',
    );
    assertInvariants(r.state);
    return r.spawnedId;
  });
  await test('Scouting beyond former country quota', () => {
    const state=createScenarioWorld(seed), club=state.clubs[state.playerClubId]!;
    const country=Object.values(state.scoutCountries)[0]!;
    for(let i=0;i<34;i++)discoverScoutTalent(state,country.countryId,i);
    const budget=club.restrictedScoutingBudget;
    const r=startScoutMission(club,country.countryId,state);
    requireCheck(r.ok,'Mission blocked after former quota');
    requireCheck(Math.abs(r.state.clubs[club.id]!.restrictedScoutingBudget-(budget-SCOUT_MISSION_COST))<1e-8,'Mission cost mismatch');
    const next=discoverScoutTalent(r.state,country.countryId,48);
    requireCheck(next.age===16 && country.scoutedPlayerIds.length===35,'New prospect missing');
    assertInvariants(r.state);
    return '35 prospects, no country cap';
  });
  await test('Scouting downgrade L5 to L1 with four missions', () => {
    let state = createScenarioWorld(seed);
    const id = state.playerClubId;
    state.clubs[id]!.staffLevels.scouting = 5;
    for (const country of Object.keys(state.scoutCountries).slice(0, 4)) {
      const r = startScoutMission(state.clubs[id]!, country, state);
      requireCheck(r.ok, 'Mission could not start');
      state = r.state;
    }
    const expected = state.clubs[id]!.activeScoutMissions.map((m) => m.completionDayIndex);
    const downgraded = downgradeStaffLevel(state.clubs[id]!, 'scouting', 1);
    requireCheck(
      downgraded.activeScoutMissions.length === 4 &&
        downgraded.activeScoutMissions.filter((m) => m.lockedSlot).length === 3 &&
        downgraded.activeScoutMissions.every((m, i) => m.completionDayIndex === expected[i]),
      'Locked slot mismatch',
    );
    return 'Four ticking missions, three locked';
  });
  await test('Mid-rollover crash and resume', async () => {
    const state = createScenarioWorld(seed),
      store = new InMemoryStore<WorldState>();
    state.calendar.dayIndex = getSeasonLength(state.calendar.utcYear) - 1;
    const stream = () => createRng(hashString(seed, 1, 'rollover'));
    const expected = await runJuly1Rollover(
      structuredClone(state),
      stream(),
      new InMemoryStore<WorldState>(),
      'career',
    );
    store.setCrashHook((e) => e.attempt === 4 && e.phase === 'after_commit');
    let crashed = false;
    try {
      await runJuly1Rollover(state, stream(), store, 'career');
    } catch (e) {
      if (!(e instanceof SimulatedCrash)) throw e;
      crashed = true;
    }
    requireCheck(crashed, 'Crash not triggered');
    const checkpoint = await store.load('career');
    requireCheck(checkpoint?.rolloverState.phase === 'in_progress', 'No resumable checkpoint');
    store.setCrashHook();
    const resumed = await runJuly1Rollover(checkpoint, stream(), store, 'career');
    requireCheck(
      JSON.stringify(resumed) === JSON.stringify(expected),
      'Resumed result differs from uninterrupted result',
    );
    assertInvariants(resumed);
    return 'Checkpoint equals uninterrupted result';
  });
  return results;
}
