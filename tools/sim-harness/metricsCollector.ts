import type { WorldState, MatchResult, FinancialAccrual } from '../../src/engine/types';
import { calculateOVR } from '../../src/engine/math/ovr';
import { calculateMarketValue } from '../../src/engine/math/valuation';
import { MATCH_TARGETS, type MatchMetric } from './calibrationTargets';

export interface MatchSummary extends Record<MatchMetric, number> {
  matches: number;
  winRate: number;
  awayWinRate: number;
  drawRate: number;
  eventSamples: number;
}
export class MatchMetrics {
  private readonly sums = Object.fromEntries(Object.keys(MATCH_TARGETS).map((k) => [k, 0])) as Record<
    MatchMetric,
    number
  >;
  private count = 0;
  private eventCount = 0;
  private homeWins = 0;
  private awayWins = 0;
  add(result: MatchResult, fullEvents = true) {
    const { home, away } = result.stats;
    const totals = {
      goals: result.homeScore + result.awayScore,
      shots: home.shots + away.shots,
      shotsOnTarget: home.shotsOnTarget + away.shotsOnTarget,
      xG: result.homeXg + result.awayXg,
      homePossession: home.possession,
      passes: home.passes + away.passes,
      saves: home.saves + away.saves,
      fouls: home.fouls + away.fouls,
      yellowCards: home.yellowCards + away.yellowCards,
      redCards: home.redCards + away.redCards,
      corners: home.corners + away.corners,
      penalties: result.events.filter((e) => e.type === 'penalty').length,
      injuries: result.events.filter((e) => e.type === 'injury').length,
    };
    this.count++;
    this.homeWins += Number(result.homeScore > result.awayScore);
    this.awayWins += Number(result.homeScore < result.awayScore);
    for (const [key, value] of Object.entries(totals)) this.sums[key as MatchMetric] += value;
    if (fullEvents) {
      this.eventCount++;
      this.sums.crosses += result.events.filter((e) => e.type === 'cross').length;
      this.sums.offsides += result.events.filter((e) => e.type === 'offside').length;
      this.sums.bigChances += result.events.filter(
        (e) => (e.type === 'shot' || e.type === 'penalty') && e.payload?.big === true,
      ).length;
    }
  }
  summary(): MatchSummary {
    const metrics = Object.fromEntries(
      Object.entries(this.sums).map(([k, v]) => [
        k,
        v / (['bigChances', 'crosses', 'offsides'].includes(k) ? this.eventCount : this.count),
      ]),
    ) as Record<MatchMetric, number>;
    return {
      ...metrics,
      matches: this.count,
      eventSamples: this.eventCount,
      winRate: (100 * this.homeWins) / this.count,
      awayWinRate: (100 * this.awayWins) / this.count,
      drawRate: (100 * (this.count - this.homeWins - this.awayWins)) / this.count,
    };
  }
}
export interface SeasonMetrics {
  seed: number;
  season: number;
  matches: number;
  meanOvr: number;
  ovrDrift: number;
  goalkeeperPercent: number;
  elite90: number;
  chronicDebtCount: number;
  chronicDebtPercent: number;
  meanValue: number;
  inflation: number;
  transfers: number;
  cash: number;
  monthlyIncome: number;
  monthlyExpenses: number;
  fiveStarL11Season: number | null;
}
const expense = (a: FinancialAccrual) =>
  a.wages +
  a.signingBonuses +
  a.transferExpenses +
  a.scoutingExpenses +
  a.staffExpenses +
  a.stadiumExpenses +
  a.campExpenses +
  a.travelExpenses +
  a.otherExpenses;
export class MetricsCollector {
  readonly match = new MatchMetrics();
  private baselineOvr: number;
  private baselineValue: number;
  private readonly monthly = new Map<string, { season: number; income: number; expenses: number }>();
  private readonly transfers = new Map<string, number>();
  private readonly fiveStarIds = new Set<string>();
  private readonly reachedL11 = new Map<string, number>();
  private lastMatchCount = 0;
  constructor(
    private readonly seed: number,
    initial: WorldState,
  ) {
    const values = this.values(initial);
    this.baselineOvr = values.meanOvr;
    this.baselineValue = values.meanValue;
    for (const c of Object.values(initial.clubs)) if (c.reputation >= 85) this.fiveStarIds.add(c.id);
  }
  private values(state: WorldState) {
    const active = Object.values(state.clubs).flatMap((c) => c.squadIds.map((id) => state.players[id]!));
    const scores = active.map((p) => calculateOVR(p.skills, p.primaryPosition));
    return {
      meanOvr: scores.reduce((a, b) => a + b, 0) / active.length,
      meanValue:
        active.reduce(
          (a, p, i) =>
            a +
            calculateMarketValue({
              age: p.age,
              ovr: scores[i]!,
              potential: p.potential,
              contractYearsRemaining: p.contract.expiresJuneYear - state.calendar.utcYear,
              position: p.primaryPosition,
            }),
          0,
        ) / active.length,
      goalkeeperPercent: (active.filter((p) => p.primaryPosition === 'GK').length * 100) / active.length,
      elite90: scores.filter((x) => x >= 90).length,
    };
  }
  observe(state: WorldState) {
    for (const c of Object.values(state.clubs)) {
      for (const m of c.monthlyLedger) {
        const season = m.year - state.dataSeason + Number(m.month >= 7);
        this.monthly.set(c.id + ':' + m.year + ':' + m.month, {
          season,
          income: m.income,
          expenses: expense(m),
        });
      }
      if (this.fiveStarIds.has(c.id) && c.stadiumLevel === 11 && !this.reachedL11.has(c.id))
        this.reachedL11.set(c.id, state.calendar.season);
    }
    for (const offer of Object.values(state.offers))
      if (offer.status === 'accepted' && !this.transfers.has(offer.id))
        this.transfers.set(offer.id, state.calendar.season);
  }
  finishSeason(state: WorldState, season: number): SeasonMetrics {
    this.observe(state);
    const v = this.values(state),
      clubs = Object.values(state.clubs),
      debt = clubs.filter((c) => c.debtSeasons >= 2).length,
      month = [...this.monthly.values()].filter((m) => m.season === season),
      total = this.match.summary().matches;
    const times = [...this.reachedL11.values()];
    const row = {
      seed: this.seed,
      season,
      matches: total - this.lastMatchCount,
      ...v,
      ovrDrift: v.meanOvr - this.baselineOvr,
      chronicDebtCount: debt,
      chronicDebtPercent: (100 * debt) / clubs.length,
      inflation: v.meanValue / this.baselineValue,
      transfers: [...this.transfers.values()].filter((s) => s === season).length,
      cash: clubs.reduce((a, c) => a + c.cash, 0),
      monthlyIncome: month.reduce((a, m) => a + m.income, 0),
      monthlyExpenses: month.reduce((a, m) => a + m.expenses, 0),
      fiveStarL11Season: times.length ? times.reduce((a, b) => a + b, 0) / times.length : null,
    };
    this.lastMatchCount = total;
    return row;
  }
}
