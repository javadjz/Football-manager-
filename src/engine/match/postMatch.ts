import {
  calculateMatchdayRevenueAndOps,
  calculateTravelCost,
  calculateMedicalRehabCost,
  getClubStars,
} from '../math/opex';
import { applyCard, serveSuspension } from '../rules/disciplineSubs';
import { ACADEMY_LEVELS, SCOUTING_LEVELS } from '../config/staff';
import { createRng, advisorySeed } from '../rng';
import { calculateMatchRating, pickMotM } from '../math/rating';
import type { WorldState, MatchFixture, MatchResult, InjurySeverity } from '../types';

export function postMatch(state: WorldState, f: MatchFixture, result: MatchResult) {
  const s = { ...state, players: { ...state.players }, clubs: { ...state.clubs } };
  const home = s.clubs[f.homeClubId]!,
    away = s.clubs[f.awayClubId]!;
  const finance = calculateMatchdayRevenueAndOps(
    home,
    home.stadiumLevel,
    f.competitionType === 'ucl' ? 10 : 0,
    0.85,
    0.85 + away.reputation / 400,
    !!f.isNeutralFinal,
  );
  const rng = createRng(result.matchSeed);
  const r = { ...result, ratings: { ...result.ratings }, revenue: finance.revenue };
  const rows = r.playerLines.map((l) => {
    const side = l.clubId === home.id ? ('home' as const) : ('away' as const);
    const events = r.events.filter((x) => x.playerId === l.playerId);
    const row = {
      ...l,
      side,
      cleanSheet:
        l.minutesPlayed >= 60 &&
        (side === 'home' ? r.awayScore : r.homeScore) === 0 &&
        ['GK', 'LB', 'CB', 'RB', 'LWB', 'RWB'].includes(l.position),
      ownGoals: events.filter((x) => x.type === 'own_goal').length,
      missedPenalties: events.filter((x) => x.type === 'penalty' && !x.payload?.goal).length,
    };
    row.rating = r.ratings[l.playerId] = calculateMatchRating(row);
    return row;
  });
  r.playerLines = rows;
  r.motmPlayerId = pickMotM(
    rows,
    r.homeScore === r.awayScore ? null : r.homeScore > r.awayScore ? 'home' : 'away',
  );
  for (const original of [home, away]) {
    const c = (s.clubs[original.id] = {
      ...original,
      currentMonthAccrued: { ...original.currentMonthAccrued },
    });
    const a = c.currentMonthAccrued,
      stars = getClubStars(c.reputation);
    const income = c === s.clubs[home.id] || f.isNeutralFinal ? finance.revenue : 0;
    const ops = f.isNeutralFinal ? finance.ops / 2 : c.id === home.id ? finance.ops : 0;
    const travel = calculateTravelCost(
      stars,
      c.opexPolicies.travelTier,
      f.competitionType,
      c.id === away.id || !!f.isNeutralFinal,
    );
    c.cash += income - ops - travel;
    a.income += income;
    a.travelExpenses += travel;
    a.stadiumExpenses += ops;
    for (const id of c.squadIds) {
      let p = serveSuspension(s.players[id]!, f.competitionType);
      const l = rows.find((x) => x.playerId === id);
      if (l) {
        p = {
          ...p,
          staminaNow: r.finalStamina?.[id] ?? p.staminaNow ?? 100,
          morale: Math.max(0, Math.min(100, (p.morale ?? 50) + l.rating - 6)),
          matchXp:
            (p.matchXp ?? 0) +
            (l.minutesPlayed / 90) * (1 + ACADEMY_LEVELS[c.staffLevels.academy].matchXpBonus),
        };
        for (const event of r.events.filter((x) => x.playerId === id)) {
          if (event.type === 'injury') {
            const severity = event.payload!.severity as InjurySeverity;
            const cost = calculateMedicalRehabCost(stars, severity);
            c.cash -= cost;
            a.otherExpenses += cost;
            p.injury = { severity, recoveryDayIndex: f.dayIndex + Number(event.payload!.days) };
          }
          if (event.type === 'yellow_card' || event.type === 'second_yellow' || event.type === 'red_card')
            p = applyCard(
              p,
              f.competitionType,
              event.type === 'yellow_card'
                ? 'yellow'
                : event.type === 'red_card'
                  ? 'direct_red'
                  : 'second_yellow',
              rng.fork(event.id),
            );
        }
      }
      s.players[id] = p;
    }
    if (c.isPlayerClub) {
      const [lo, hi] = SCOUTING_LEVELS[c.staffLevels.scouting].freeNotes;
      r.scoutingNotes = rows
        .filter((l) => l.clubId !== c.id)
        .sort((a, b) => b.rating - a.rating)
        .slice(0, createRng(advisorySeed(result.matchSeed)).int(lo, hi))
        .map((x) => x.playerId);
    }
  }
  return { state: s, result: r };
}
