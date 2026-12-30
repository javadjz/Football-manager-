import { createScenarioWorld } from '../scenarioWorld';
import { hashString } from '../../../src/engine/rng';
import { SKILL_KEYS } from '../../../src/engine/math/skills';
import { pickNpcLineup } from '../../../src/engine/ai/npcLineupTactics';
import { createMatchContext } from '../../../src/engine/match/context';
import { createLiveMatchSession, simulateMatch } from '../../../src/engine/match/runner';
import { simulateTier2 } from '../../../src/engine/match/tier2Engine';
import {
  TACTICAL_COUNTER_MATRIX,
  TACTICAL_STYLE_IDS,
  getGegenpressBonusScale,
} from '../../../src/engine/config/tactics';
import type { TacticalStyleId } from '../../../src/engine/types';
import {
  MATCH_TARGETS,
  PARITY_TARGETS,
  TACTICS_TARGETS,
  evaluateTargets,
  evaluateTarget,
} from '../calibrationTargets';
import { MatchMetrics } from '../metricsCollector';

function makeContexts(seed: number) {
  const world = createScenarioWorld(seed),
    f = Object.values(world.competitions.leagues)[0]!.fixtures[0]!;
  const fixture = { ...f, isNeutralFinal: true };
  return (homeStyle: TacticalStyleId, awayStyle: TacticalStyleId, gap = 0) => {
    const select = (id: string, style: TacticalStyleId, score: number) => {
      const club = structuredClone(world.clubs[id]!);
      club.reputation = 80;
      club.staffSettings.autoTriageMode = 'MANUAL';
      club.staffLevels = { analyst: 1, fitness: 1, medical: 1, academy: 1, scouting: 1 };
      const players = Object.fromEntries(
        club.squadIds.map((id) => {
          const p = structuredClone(world.players[id]!);
          p.age = 25;
          p.staminaNow = 100;
          p.morale = 50;
          p.linePerkId = null;
          p.weakFootStars = 4;
          for (const k of SKILL_KEYS) p.skills[k] = score;
          return [id, p];
        }),
      );
      return { club, ...pickNpcLineup(club, players, fixture, { style, formation: '4-4-2-flat' }) };
    };
    return {
      ...createMatchContext(
        fixture,
        select(f.homeClubId, homeStyle, 80 + gap),
        select(f.awayClubId, awayStyle, 80),
        seed,
      ),
      knockout: false,
    };
  };
}
export function runParity(seed = 2026, matchesPerGap = 500) {
  const context = makeContexts(seed),
    rows = [];
  for (const gap of [0, 5, 10, 15]) {
    const live = new MatchMetrics(),
      compact = new MatchMetrics(),
      ctx = context('balanced_midblock', 'balanced_midblock', gap);
    let skipMismatches = 0;
    for (let i = 0; i < matchesPerGap; i++) {
      const matchSeed = hashString(seed, 'parity', gap, i),
        first = simulateMatch(matchSeed, [], { ctx, advisor: false });
      live.add(first);
      compact.add(simulateTier2({ ...ctx, matchSeed }), false);
      const session = createLiveMatchSession(matchSeed, ctx, { advisor: false });
      session.advanceTo(60);
      const prefix = JSON.stringify(session.engine.result.events),
        skipped = session.skip();
      if (
        JSON.stringify(skipped) !== JSON.stringify(first) ||
        JSON.stringify(skipped.events.filter((e) => e.minute <= 60)) !== prefix
      )
        skipMismatches++;
    }
    const a = live.summary(),
      b = compact.summary();
    const differences = {
      goals: Math.abs(a.goals - b.goals),
      xG: Math.abs(a.xG - b.xG),
      yellowCards: Math.abs(a.yellowCards - b.yellowCards),
      winRate: Math.abs(a.winRate - b.winRate),
    };
    rows.push({
      gap,
      matches: matchesPerGap,
      skipMismatches,
      tier1: a,
      tier2: b,
      parity: evaluateTargets(differences, PARITY_TARGETS),
      baseline: gap === 0 ? evaluateTargets<keyof typeof MATCH_TARGETS>(a, MATCH_TARGETS) : [],
    });
  }
  return rows;
}
export function runTactics(seed = 2026, matchesPerPair = 200) {
  const contexts = makeContexts(seed),
    table = TACTICAL_COUNTER_MATRIX as Record<TacticalStyleId, Record<TacticalStyleId, number>>;
  const styles = TACTICAL_STYLE_IDS,
    totals = Object.fromEntries(styles.map((s) => [s, { wins: 0, matches: 0 }])) as Record<
      TacticalStyleId,
      { wins: number; matches: number }
    >;
  const rows = [];
  let swingSum = 0,
    swingPairs = 0,
    staminaDrop = 0,
    lateDrop = 0,
    gegenCount = 0,
    thresholdCount = 0;
  for (let a = 0; a < styles.length; a++)
    for (let b = a + 1; b < styles.length; b++) {
      const home = styles[a]!,
        away = styles[b]!,
        ctx = contexts(home, away),
        counter = table[home][away];
      let homeWins = 0,
        awayWins = 0,
        baselineHomeWins = 0,
        baselineAwayWins = 0;
      for (let i = 0; i < matchesPerPair; i++) {
        const matchSeed = hashString(seed, 'tactics', home, away, i),
          session = createLiveMatchSession(matchSeed, ctx, { advisor: false });
        if (home === 'gegenpress' || away === 'gegenpress') {
          const side = home === 'gegenpress' ? 'home' : 'away';
          const mean = () => {
            const xi = session.engine.ctx[side].xi;
            return xi.reduce((s, p) => s + p.stamina, 0) / xi.length;
          };
          session.advanceTo(45);
          const mid = mean();
          session.advanceTo(75);
          const late = mean();
          session.advanceTo(90);
          staminaDrop += mid - mean();
          lateDrop += 1 - getGegenpressBonusScale(75, late);
          thresholdCount += Number(late <= 50);
          gegenCount++;
        }
        const r = session.skip();
        homeWins += Number(r.homeScore > r.awayScore);
        awayWins += Number(r.awayScore > r.homeScore);
        // Paired counter-neutral control; restore the engine configuration immediately.
        if (counter !== 0) {
          table[home][away] = 0;
          table[away][home] = 0;
          try {
            const control = simulateMatch(matchSeed, [], { ctx, advisor: false });
            baselineHomeWins += Number(control.homeScore > control.awayScore);
            baselineAwayWins += Number(control.awayScore > control.homeScore);
          } finally {
            table[home][away] = counter;
            table[away][home] = -counter;
          }
        }
      }
      totals[home].wins += homeWins;
      totals[away].wins += awayWins;
      totals[home].matches += matchesPerPair;
      totals[away].matches += matchesPerPair;
      const swing =
        counter === 0
          ? null
          : (100 * (counter > 0 ? homeWins - baselineHomeWins : awayWins - baselineAwayWins)) /
            matchesPerPair;
      if (swing !== null) {
        swingSum += swing;
        swingPairs++;
      }
      rows.push({
        home,
        away,
        counter,
        homeWinRate: (100 * homeWins) / matchesPerPair,
        awayWinRate: (100 * awayWins) / matchesPerPair,
        counterSwing: swing,
      });
    }
  const styleRates = styles.map((style) => ({
    style,
    winRate: (100 * totals[style].wins) / totals[style].matches,
  }));
  const maxStyleWinRate = Math.max(...styleRates.map((s) => s.winRate)),
    counterSwing = swingSum / swingPairs,
    fatigueDrop = staminaDrop / gegenCount;
  return {
    rows,
    styleRates,
    gegenpress: {
      meanSecondHalfStaminaDrop: fatigueDrop,
      lateBonusReductionPercent: (100 * lateDrop) / gegenCount,
      thresholdRate: (100 * thresholdCount) / gegenCount,
      rulePass: getGegenpressBonusScale(74, 49) === 1 && getGegenpressBonusScale(75, 49) < 1,
    },
    checks: {
      maxStyleWinRate: evaluateTarget(maxStyleWinRate, TACTICS_TARGETS.maxStyleWinRate),
      counterSwing: evaluateTarget(counterSwing, TACTICS_TARGETS.counterSwing),
      fatigueDrop: evaluateTarget(fatigueDrop, TACTICS_TARGETS.fatigueDrop),
    },
    counterSwing,
  };
}
