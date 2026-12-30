import { getSlotDayIndex } from '../calendar';
import { createRng, hashString } from '../rng';
import type { MatchFixture } from '../types/match';
import type { FixtureParticipant, KnockoutFixturePlan, KnockoutRound } from '../types/world';
import type { LeagueId, SlotType } from '../types/enums';

export interface RoundRobinMatch { homeClubId: string; awayClubId: string }
export function doubleRoundRobin(clubIds: readonly string[], seed: number): RoundRobinMatch[][] {
  if (clubIds.length < 2 || clubIds.length % 2 !== 0 || new Set(clubIds).size !== clubIds.length) throw new Error('Round robin requires unique even team count');
  const ring = createRng(seed).shuffle([...clubIds].sort());
  const first: RoundRobinMatch[][] = [];
  for (let round = 0; round < ring.length - 1; round++) {
    const matches: RoundRobinMatch[] = [];
    for (let i = 0; i < ring.length / 2; i++) {
      const a = ring[i]!;
      const b = ring[ring.length - 1 - i]!;
      const flip = i === 0 ? round % 2 === 1 : (round + i) % 2 === 1;
      matches.push({ homeClubId: flip ? b : a, awayClubId: flip ? a : b });
    }
    first.push(matches);
    ring.splice(1, 0, ring.pop()!);
  }
  return [...first, ...first.map(round => round.map(match => ({ homeClubId: match.awayClubId, awayClubId: match.homeClubId })))];
}

export function generateLeagueFixtures(leagueId: LeagueId, clubIds: readonly string[], season: number, careerSeed: number): MatchFixture[] {
  const size = clubIds.length;
  if (size !== 20 && size !== 18 && size !== 16) throw new Error('Unsupported league size');
  if (leagueId === 'IRN_1' && size !== 16) throw new Error('IRN_1 must have 16 clubs');
  return doubleRoundRobin(clubIds, hashString(careerSeed, season, leagueId, 'league')).flatMap((round, index) =>
    round.map((match, pairing) => ({
      id: leagueId + ':' + season + ':W' + (index + 1) + ':' + (pairing + 1), competitionId: leagueId,
      competitionType: 'league', leagueId, season, slot: 'A', dayIndex: getSlotDayIndex(index + 1, 'A'), ...match,
    })),
  );
}

export interface KnockoutSchedule { plans: KnockoutFixturePlan[]; rounds: KnockoutRound[] }

const club = (clubId: string): FixtureParticipant => ({ kind: 'club', clubId });
const winner = (tieId: string): FixtureParticipant => ({ kind: 'winner', tieId });

export function generateDomesticCup(leagueId: LeagueId, clubIds: readonly string[], season: number, careerSeed: number): KnockoutSchedule {
  if (![16,18,20].includes(clubIds.length) || new Set(clubIds).size !== clubIds.length) throw new Error('Invalid cup participants');
  const competitionId = leagueId + ':cup';
  const rng = createRng(hashString(careerSeed, season, competitionId));
  const shuffled = rng.shuffle([...clubIds].sort());
  const plans: KnockoutFixturePlan[] = [];
  const rounds: KnockoutRound[] = [];
  let participants: FixtureParticipant[] = [];
  function round(id: string, week: number, teams: readonly FixtureParticipant[]): FixtureParticipant[] {
    const next: FixtureParticipant[] = [];
    const fixtureIds: string[] = [];
    for (let i = 0; i < teams.length; i += 2) {
      const home = teams[i], away = teams[i + 1];
      if (!home || !away) throw new Error('Uneven cup bracket');
      const tieId = competitionId + ':' + season + ':' + id + ':' + (i / 2 + 1);
      const fixtureId = tieId + ':1';
      plans.push({ id: fixtureId, tieId, competitionId, competitionType: 'cup', leagueId, season, slot: 'B', dayIndex: getSlotDayIndex(week, 'B'), home, away, neutralFinal: id === 'final' });
      fixtureIds.push(fixtureId);
      next.push(winner(tieId));
    }
    if (fixtureIds.length) rounds.push({ id, fixtureIds, qualifiedClubIds: [] });
    return next;
  }
  const prelimTeams = (shuffled.length - 16) * 2;
  if (prelimTeams) participants = round('preliminary', 3, shuffled.slice(0, prelimTeams).map(club));
  participants.push(...shuffled.slice(prelimTeams).map(club));
  participants = round('round_of_16', 7, rng.fork('r16').shuffle(participants));
  participants = round('quarter_final', 15, participants);
  participants = round('semi_final', 22, participants);
  round('final', 29, participants);
  return { plans, rounds };
}
export interface FixtureResolution {
  winners: Readonly<Record<string, string>>;
  groups?: Readonly<Record<string, readonly string[]>>;
}
function resolveParticipant(source: FixtureParticipant, resolved: FixtureResolution): string | undefined {
  if (source.kind === 'club') return source.clubId;
  if (source.kind === 'winner') return Object.hasOwn(resolved.winners, source.tieId) ? resolved.winners[source.tieId] : undefined;
  return resolved.groups?.[source.groupId]?.[source.rank - 1];
}
export function resolveKnockoutFixture(plan: KnockoutFixturePlan, resolved: FixtureResolution): MatchFixture | null {
  const homeClubId = resolveParticipant(plan.home, resolved), awayClubId = resolveParticipant(plan.away, resolved);
  if (!homeClubId || !awayClubId) return null;
  if (homeClubId === awayClubId) throw new Error('A club cannot play itself');
  return { id: plan.id, competitionId: plan.competitionId, competitionType: plan.competitionType,
    leagueId: plan.leagueId, season: plan.season, slot: plan.slot as SlotType, dayIndex: plan.dayIndex, homeClubId, awayClubId, isNeutralFinal: plan.neutralFinal };
}
