import { LEAGUE_CONFIG } from '../config/competitions';
import type {
  ArchivedSeason,
  ArchivedMatchScore,
  ArchivedPlayerSeason,
  CompetitionState,
  LeagueId,
  WorldState,
} from '../types';
import { generateDomesticCup, generateLeagueFixtures, resolveKnockoutFixture } from './fixtures';
import { emptyStanding } from './standings';
import { generateUcl, selectUclEntrants, type UclEntrant } from './uclDraw';

/** Retain season results and aggregate statistics without retaining raw match events. */
export function archiveSeason(competitions: CompetitionState, season: number): ArchivedSeason {
  const leagues = Object.values(competitions.leagues);
  const cups = Object.values(competitions.cups);
  const comps = [...leagues, ...cups, ...(competitions.ucl ? [competitions.ucl] : [])];
  const scores: ArchivedMatchScore[] = [];
  const playerStats: Record<string, ArchivedPlayerSeason> = {};
  for (const comp of comps) {
    if (comp.season !== season) continue;
    for (const fixture of comp.fixtures) {
      const r = comp.results[fixture.id];
      if (!r) continue;
      scores.push({
        fixtureId: r.fixtureId,
        competitionId: fixture.competitionId,
        homeClubId: fixture.homeClubId,
        awayClubId: fixture.awayClubId,
        dayIndex: fixture.dayIndex,
        homeScore: r.homeScore,
        awayScore: r.awayScore,
        matchSeed: r.matchSeed,
        ...(r.penalties ? { penalties: { ...r.penalties } } : {}),
        appliedCommands: r.appliedCommands.map((command) => ({
          ...command,
          payload: { ...command.payload },
        })) as ArchivedMatchScore['appliedCommands'],
      });
      for (const line of r.playerLines) {
        if (line.minutesPlayed <= 0) continue;
        const p = (playerStats[line.playerId] ??= {
          appearances: 0,
          minutes: 0,
          goals: 0,
          assists: 0,
          averageRating: 0,
        });
        p.appearances++;
        p.minutes += line.minutesPlayed;
        p.goals += line.goals;
        p.assists += line.assists;
        p.averageRating += (line.rating - p.averageRating) / p.appearances;
      }
    }
  }
  return {
    season,
    standings: Object.fromEntries(
      leagues.map((league) => [league.id, league.standings.map((row) => ({ ...row }))]),
    ),
    cupWinners: Object.fromEntries(cups.map((cup) => [cup.id, cup.winnerClubId])),
    uclWinner: competitions.ucl?.winnerClubId ?? null,
    scores,
    playerStats,
  };
}

/** Rebuild the complete calendar from previous league rankings and the defending UCL holder.
 * No global RNG is consumed; all draws are isolated by careerSeed and new season.
 */
export function nextSeasonCompetitions(state: WorldState, season: number): CompetitionState {
  const previous = state.competitions;
  const competitions: CompetitionState = { leagues: {}, cups: {}, ucl: null };
  const rankings: Record<LeagueId, string[]> = {};
  for (const cfg of LEAGUE_CONFIG) {
    const old = previous.leagues[cfg.id];
    if (!old || old.season !== season - 1) throw Error('Missing previous league: ' + cfg.id);
    // Standings have already been sorted by the league's official tie-breaker.
    const ids = old.standings.map((row) => row.clubId);
    if (
      ids.length !== cfg.clubCount ||
      new Set(ids).size !== cfg.clubCount ||
      ids.some((id) => !old.clubIds.includes(id) || state.clubs[id]?.leagueId !== cfg.id)
    )
      throw Error('Invalid previous standings: ' + cfg.id);
    rankings[cfg.id] = ids;
    competitions.leagues[cfg.id] = {
      id: cfg.id,
      name: old.name,
      season,
      clubIds: [...ids],
      standings: ids.map(emptyStanding),
      fixtures: generateLeagueFixtures(cfg.id, ids, season, state.careerSeed),
      results: {},
    };
    const cup = generateDomesticCup(cfg.id, ids, season, state.careerSeed);
    const id = cfg.id + ':cup';
    competitions.cups[id] = {
      id,
      leagueId: cfg.id,
      season,
      clubIds: [...ids],
      winnerClubId: null,
      results: {},
      fixtures: cup.plans.flatMap((p) => {
        const fixture = resolveKnockoutFixture(p, { winners: {} });
        return fixture ? [fixture] : [];
      }),
      knockoutRounds: cup.rounds,
      knockoutPlans: cup.plans,
    };
  }
  const entrants: UclEntrant[] = Object.values(state.clubs).map((club) => ({
    clubId: club.id,
    leagueId: club.leagueId,
    reputation: club.reputation,
    isLeagueChampion: false,
  }));
  const holder = previous.ucl?.winnerClubId ?? undefined;
  competitions.ucl = generateUcl(
    selectUclEntrants(entrants, rankings, holder),
    season,
    state.careerSeed,
    holder,
  );
  return competitions;
}
