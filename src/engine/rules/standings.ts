import { hashString } from '../rng';
import type { MatchFixture, MatchResult } from '../types/match';
import type { StandingsRow } from '../types/world';

export type StandingCounts = Omit<StandingsRow, 'clubId'>;
export interface StandingsWithSplits extends StandingsRow {
  home: StandingCounts;
  away: StandingCounts;
  neutral: StandingCounts;
}
export type FixtureScore = Pick<MatchResult, 'homeScore' | 'awayScore'>;

function emptyCounts(): StandingCounts {
  return { played: 0, won: 0, drawn: 0, lost: 0, goalsFor: 0, goalsAgainst: 0, goalDifference: 0, points: 0 };
}
export function emptyStanding(clubId: string): StandingsWithSplits {
  return { clubId, ...emptyCounts(), home: emptyCounts(), away: emptyCounts(), neutral: emptyCounts() };
}
function add(row: StandingCounts, gf: number, ga: number): void {
  row.played++;
  row.goalsFor += gf; row.goalsAgainst += ga; row.goalDifference += gf - ga;
  if (gf > ga) { row.won++; row.points += 3; }
  else if (gf === ga) { row.drawn++; row.points++; }
  else row.lost++;
}
function compareMetrics(a: StandingCounts, b: StandingCounts): number {
  return b.points - a.points || b.goalDifference - a.goalDifference || b.goalsFor - a.goalsFor;
}
export function computeStandings(
  clubIds: readonly string[], fixtures: readonly MatchFixture[], results: Readonly<Record<string, FixtureScore>>, seed: number,
): StandingsWithSplits[] {
  if (new Set(clubIds).size !== clubIds.length) throw new Error('Duplicate clubs');
  const rows = new Map(clubIds.map(id => [id, emptyStanding(id)]));
  const played: { fixture: MatchFixture; score: FixtureScore }[] = [];
  const fixtureIds = new Set<string>();
  for (const fixture of fixtures) {
    if (fixtureIds.has(fixture.id)) throw new Error('Duplicate fixture: ' + fixture.id);
    fixtureIds.add(fixture.id);
    const score = Object.hasOwn(results, fixture.id) ? results[fixture.id] : undefined;
    if (!score) continue;
    if (!Number.isSafeInteger(score.homeScore) || !Number.isSafeInteger(score.awayScore) || score.homeScore < 0 || score.awayScore < 0) throw new Error('Invalid fixture score');
    const home = rows.get(fixture.homeClubId), away = rows.get(fixture.awayClubId);
    if (!home || !away || home === away) throw new Error('Invalid standings fixture: ' + fixture.id);
    add(home, score.homeScore, score.awayScore); add(away, score.awayScore, score.homeScore);
    add(fixture.isNeutralFinal ? home.neutral : home.home, score.homeScore, score.awayScore);
    add(fixture.isNeutralFinal ? away.neutral : away.away, score.awayScore, score.homeScore);
    played.push({ fixture, score });
  }
  const byPoints = new Map<number, StandingsWithSplits[]>();
  for (const row of rows.values()) {
    const group = byPoints.get(row.points) ?? [];
    group.push(row); byPoints.set(row.points, group);
  }
  const sorted: StandingsWithSplits[] = [];
  for (const pts of [...byPoints.keys()].sort((a,b) => b-a)) {
    const group = byPoints.get(pts)!;
    const mini = new Map(group.map(row => [row.clubId, emptyCounts()]));
    if (group.length >= 3) for (const { fixture, score } of played) {
      const home = mini.get(fixture.homeClubId), away = mini.get(fixture.awayClubId);
      if (home && away) { add(home, score.homeScore, score.awayScore); add(away, score.awayScore, score.homeScore); }
    }
    group.sort((a,b) => {
      const head = group.length >= 3 ? compareMetrics(mini.get(a.clubId)!, mini.get(b.clubId)!) : 0;
      return head || compareMetrics(a,b) || hashString(seed, a.clubId) - hashString(seed,b.clubId) ||
        (a.clubId < b.clubId ? -1 : a.clubId > b.clubId ? 1 : 0);
    });
    sorted.push(...group);
  }
  return sorted;
}
