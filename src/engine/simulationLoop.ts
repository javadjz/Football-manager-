import { selectClubLineup } from './rules/clubSelection';
import { createMatchContext } from './match/context';
import { simulateTier2 } from './match/tier2Engine';
import { postMatch } from './match/postMatch';
import { getCalendarWeek, dayIndexToUtcDate, getSeasonLength, COMPETITION_CALENDAR } from './calendar';
import type { WorldState, MatchFixture, MatchResult, MonthlyLedger, FinancialAccrual } from './types';
import type { RngProvider, StateStore } from './interfaces';
import { matchSeed, createRng, hashString } from './rng';
import { calculateCampCost, calculateMonthlyClubOpEx, getClubStars, getSponsorInstallment } from './math/opex';
import { runJan1Transition, runJuly1Rollover } from './rules/rolloverRegenAwards';
import { getCareerAbsoluteDay, resolveEndOfDayOffers } from './rules/transfersLoans';
import { resolveKnockoutFixture } from './rules/fixtures';
import { computeStandings } from './rules/standings';
import { discoverScoutTalent } from './rules/scoutingAcademy';
import { npcFinanceStaff } from './ai/npcFinanceStaff';
import { annualCommercialRevenue, getFanCount } from './math/commercial';
import { runNpcRecruitment } from './ai/npcTransfers';
import { TRAINING_MODE_CONFIG } from './config/ageCurve';
import { applyDebtModeGuards } from './rules/stadiumFinance';
export interface AdvanceOptions {
  store: StateStore<WorldState>;
  slot?: string;
  autoSkip?: boolean;
  liveResult?: MatchResult;
  simulate?: (fixture: MatchFixture, state: WorldState, seed: number) => MatchResult;
  afterMatch?: (state: WorldState, fixture: MatchFixture, result: MatchResult) => WorldState;
}
function prepare(s: WorldState) {
  const { utcYear, dayIndex, currentCW, season } = s.calendar;
  const date = dayIndexToUtcDate(utcYear, dayIndex),
    today = getCareerAbsoluteDay(s);
  const rest = COMPETITION_CALENDAR[currentCW - 1]?.week === null;
  for (let c of Object.values(s.clubs)) {
    c = s.clubs[c.id] = applyDebtModeGuards(c).club;
    if (date.day === 1) {
      if (dayIndex || season > 1) {
        const entry = {
          ...c.currentMonthAccrued,
          year: date.year - Number(date.month === 1),
          month: date.month === 1 ? 12 : date.month - 1,
          closingCash: c.cash,
        };
        c.monthlyLedger = [...c.monthlyLedger, entry].slice(-12) as unknown as MonthlyLedger;
        c.currentMonthAccrued = Object.fromEntries(
          Object.keys(entry)
            .filter((k) => k in c.currentMonthAccrued)
            .map((k) => [k, 0]),
        ) as unknown as FinancialAccrual;
      }
      if (!c.isPlayerClub) c = s.clubs[c.id] = npcFinanceStaff(c, s.players, 0, dayIndex, today).club;
      const m = calculateMonthlyClubOpEx(c, s.players),
        commercial = annualCommercialRevenue(c, s.competitions.leagues[c.leagueId]!.clubIds.length),
        broadcast = commercial.broadcast / 12, merchandise = commercial.merchandise / 12,
        income = getSponsorInstallment(c.sponsorAnnual, date.month) + broadcast + merchandise;
      c.fanCount = getFanCount(c);
      c.cash += income - m.total;
      const a = c.currentMonthAccrued;
      a.income += income;
      a.broadcastIncome = (a.broadcastIncome ?? 0) + broadcast;
      a.merchandiseIncome = (a.merchandiseIncome ?? 0) + merchandise;
      c.seasonalLedgerSummary.broadcastIncome = (c.seasonalLedgerSummary.broadcastIncome ?? 0) + broadcast;
      c.seasonalLedgerSummary.merchandiseIncome = (c.seasonalLedgerSummary.merchandiseIncome ?? 0) + merchandise;
      a.wages += m.playerWages;
      a.staffExpenses += m.totalStaffWages;
      a.stadiumExpenses += m.stadiumMaintenance;
      a.otherExpenses += m.academyBase + m.academyPlayers + m.adminUtilities + m.insurance + m.payrollTax;
      c = s.clubs[c.id] = applyDebtModeGuards(c).club;
      if (dayIndex === 0) {
        const camp = calculateCampCost(getClubStars(c.reputation), c.opexPolicies.preSeasonCampTier);
        c.cash -= camp;
        c.currentMonthAccrued.campExpenses += camp;
      }
    }
    for (const id of [...c.squadIds, ...c.academyIds]) {
      const p = s.players[id]!;
      if (p.injury && p.injury.recoveryDayIndex <= dayIndex) delete p.injury;
      p.staminaNow = Math.min(
        100,
        (p.staminaNow ?? 100) + (rest ? 18 : 10) / TRAINING_MODE_CONFIG[c.trainingMode].fatigueMultiplier,
      );
      if (rest && !p.injury)
        p.trainingXp = (p.trainingXp ?? 0) + TRAINING_MODE_CONFIG[c.trainingMode].xpMultiplier[0];
    }
    c.activeScoutMissions = c.activeScoutMissions.filter((m) => {
      if (m.completionDayIndex > today) return true;
      discoverScoutTalent(s,m.countryCode,today);
      return false;
    });
  }
}
export function todaysFixtures(s: WorldState) {
  const { leagues, cups, ucl } = s.competitions;
  const due: MatchFixture[] = [];
  for (const comp of [...Object.values(leagues), ...Object.values(cups), ucl]) {
    if (!comp || comp.season !== s.calendar.season) continue;
    if ('knockoutPlans' in comp) {
      const winners: Record<string, string> = {};
      for (const round of comp.knockoutRounds) {
        const ties = new Map<string, MatchFixture[]>();
        for (const plan of comp.knockoutPlans.filter((p) => round.fixtureIds.includes(p.id))) {
          const f = comp.fixtures.find((x) => x.id === plan.id);
          if (!f) continue;
          const list = ties.get(plan.tieId) ?? [];
          list.push(f);
          ties.set(plan.tieId, list);
        }
        for (const [id, legs] of ties) {
          if (
            legs.length !== comp.knockoutPlans.filter((p) => p.tieId === id).length ||
            legs.some((f) => !comp.results[f.id])
          )
            continue;
          const last = legs.at(-1)!,
            r = comp.results[last.id]!;
          const margin = legs.reduce(
            (n, f) =>
              n +
              (f.homeClubId === last.homeClubId ? 1 : -1) *
                (comp.results[f.id]!.homeScore - comp.results[f.id]!.awayScore),
            0,
          );
          if (margin === 0 && !r.penalties) throw Error('Missing shootout ' + id);
          winners[id] =
            (margin || r.penalties!.home - r.penalties!.away) > 0 ? last.homeClubId : last.awayClubId;
          if (last.isNeutralFinal) comp.winnerClubId = winners[id]!;
        }
      }
      for (const plan of comp.knockoutPlans)
        if (plan.dayIndex === s.calendar.dayIndex && !comp.fixtures.some((f) => f.id === plan.id)) {
          const groups = Object.fromEntries(
            (ucl?.groups ?? []).map((g) => [g.id, g.standings.map((r) => r.clubId)]),
          );
          const f = resolveKnockoutFixture(plan, { winners, groups });
          if (!f) throw Error('Unresolved fixture ' + plan.id);
          comp.fixtures.push(f);
        }
    }
    due.push(...comp.fixtures.filter((f) => f.dayIndex === s.calendar.dayIndex && !comp.results[f.id]));
  }
  return due;
}
export async function advanceSeasonDay(state: WorldState, rng: RngProvider, opts: AdvanceOptions) {
  let s = {
    ...state,
    clubs: structuredCopy(state.clubs),
    players: { ...state.players },
    scoutCountries: structuredCopy(state.scoutCountries),
    competitions: { ...state.competitions },
  };
  for (const c of Object.values(s.clubs))
    for (const id of [...c.squadIds, ...c.academyIds]) s.players[id] = { ...s.players[id]! };
  const { season, dayIndex, utcYear } = s.calendar,
    key = season + ':' + dayIndex;
  if (s.preparedDay !== key) {
    prepare(s);
    if (dayIndex === 184) s = runJan1Transition(s, rng);
    if (dayIndex === 0 || dayIndex === 184) s = runNpcRecruitment(s, rng.fork("npc-market:" + key));
    s.preparedDay = key;
  }
  const nextComp = s.competitions;
  const cloneComp = <T extends { fixtures: MatchFixture[]; results: Record<string, MatchResult> }>(c: T) => ({
    ...c,
    fixtures: [...c.fixtures],
    results: { ...c.results },
  });
  nextComp.leagues = Object.fromEntries(
    Object.entries(nextComp.leagues).map(([id, c]) => [id, cloneComp(c)]),
  );
  nextComp.cups = Object.fromEntries(Object.entries(nextComp.cups).map(([id, c]) => [id, cloneComp(c)]));
  if (nextComp.ucl)
    nextComp.ucl = { ...cloneComp(nextComp.ucl), groups: nextComp.ucl.groups.map((g) => ({ ...g })) };
  const due = todaysFixtures(s);
  const live = due.find((f) => [f.homeClubId, f.awayClubId].includes(s.playerClubId));
  if (live && !opts.autoSkip && !opts.liveResult) return { state: s, deferred: live };
  for (const f of due) {
    const seed = matchSeed(s.careerSeed, season, f.slot, f.id);
    const r =
      f === live && opts.liveResult ? opts.liveResult : (opts.simulate ?? simulateScheduled)(f, s, seed);
    if (r.fixtureId !== f.id || r.matchSeed !== seed) throw Error('Result mismatch');
    const comp =
      f.competitionType === 'league'
        ? nextComp.leagues[f.competitionId]!
        : f.competitionType === 'cup'
          ? nextComp.cups[f.competitionId]!
          : nextComp.ucl!;
    comp.results[f.id] = r;
    s.lastMatchSeed = seed;
    if (opts.afterMatch) s = opts.afterMatch(s, f, r);
    else {
      const settled = postMatch(s, f, r);
      s = settled.state;
      comp.results[f.id] = settled.result;
    }
  }
  if (due.length) {
    for (const l of Object.values(nextComp.leagues))
      if (due.some((f) => f.competitionId === l.id))
        l.standings = computeStandings(l.clubIds, l.fixtures, l.results, s.careerSeed);
    const u = nextComp.ucl;
    if (u)
      for (const g of u.groups)
        if (due.some((f) => g.fixtureIds.includes(f.id)))
          g.standings = computeStandings(
            g.clubIds,
            u.fixtures.filter((f) => g.fixtureIds.includes(f.id)),
            u.results,
            s.careerSeed,
          );
  }
  s = resolveEndOfDayOffers(s, rng);
  if (dayIndex + 1 === getSeasonLength(utcYear))
    s = await runJuly1Rollover(
      s,
      createRng(hashString(s.careerSeed, season, 'rollover')),
      opts.store,
      opts.slot,
    );
  else s.calendar = { ...s.calendar, dayIndex: dayIndex + 1, currentCW: getCalendarWeek(dayIndex + 1) };
  return { state: s, deferred: null };
}
function structuredCopy<T>(data: T): T {
  return JSON.parse(JSON.stringify(data));
}

function simulateScheduled(f: MatchFixture, s: WorldState, seed: number) {
  const select = (id: string) => {
    const club = s.clubs[id]!;
    return selectClubLineup(club, s.players, f);
  };
  const ctx = createMatchContext(f, select(f.homeClubId), select(f.awayClubId), seed);
  const u = s.competitions.ucl;
  if (
    f.competitionType === 'ucl' &&
    f.id.endsWith(':2') &&
    !u?.groups.some((g) => g.fixtureIds.includes(f.id))
  ) {
    const first = u?.results[f.id.slice(0, -1) + '1'];
    if (!first) throw Error('Missing first leg ' + f.id);
    ctx.knockout = true;
    ctx.aggregateDiff = first.awayScore - first.homeScore;
  }
  return simulateTier2(ctx);
}
