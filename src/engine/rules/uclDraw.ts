import { getSlotDayIndex } from '../calendar';
import { LEAGUE_CONFIG } from '../config/competitions';
import { createRng, hashString } from '../rng';
import type { LeagueId } from '../types/enums';
import type { MatchFixture } from '../types/match';
import type { FixtureParticipant, KnockoutFixturePlan, KnockoutRound, UclGroup, UclPots, UclState } from '../types/world';
import { doubleRoundRobin } from './fixtures';

export interface UclEntrant { clubId: string; leagueId: LeagueId; reputation: number; isLeagueChampion: boolean }
export type EntrantPots = readonly [readonly UclEntrant[], readonly UclEntrant[], readonly UclEntrant[], readonly UclEntrant[]];
export const UCL_GROUP_IDS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'] as const;

const compare = (a: UclEntrant, b: UclEntrant): number =>
  b.reputation - a.reputation || (a.clubId < b.clubId ? -1 : a.clubId > b.clubId ? 1 : 0);

export function selectUclEntrants(clubs: readonly UclEntrant[], leagueRankings: Readonly<Record<LeagueId, readonly string[]>>, holderId?: string): UclEntrant[] {
  const byId = new Map(clubs.map(c => [c.clubId, c]));
  const selected: UclEntrant[] = [];
  for (const config of LEAGUE_CONFIG) {
    const ranking = leagueRankings[config.id];
    if (!ranking || ranking.length < config.uclBerths || new Set(ranking).size !== ranking.length) throw new Error('Invalid UCL league ranking: ' + config.id);
    const ids = ranking.slice(0, config.uclBerths);
    const holder = holderId ? byId.get(holderId) : undefined;
    if (holder?.leagueId === config.id && !ids.includes(holder.clubId)) ids[ids.length - 1] = holder.clubId;
    for (const id of ids) {
      const entrant = byId.get(id);
      if (!entrant || entrant.leagueId !== config.id) throw new Error('Unknown UCL entrant: ' + id);
      selected.push({ ...entrant, isLeagueChampion: ranking[0] === id });
    }
  }
  if (selected.length !== 32 || new Set(selected.map(c => c.clubId)).size !== 32 || (holderId && !selected.some(c => c.clubId === holderId))) throw new Error('Invalid UCL berth allocation');
  return selected;
}

export function buildUclPots(entrants: readonly UclEntrant[], holderId?: string): EntrantPots {
  if (entrants.length !== 32 || new Set(entrants.map(e => e.clubId)).size !== 32 || entrants.some(e => !Number.isFinite(e.reputation) || e.reputation < 1 || e.reputation > 100)) throw new Error('Expected 32 valid UCL entrants');
  const champions = entrants.filter(e => e.isLeagueChampion && e.clubId !== holderId).sort(compare);
  const holder = holderId ? entrants.find(e => e.clubId === holderId) : undefined;
  if (holderId && !holder) throw new Error('UCL holder must qualify');
  const pot1 = holder ? [holder, ...champions.slice(0, 7)] : champions.slice(0, 8);
  if (pot1.length !== 8) throw new Error('Insufficient league champions for pot 1');
  const inPot1 = new Set(pot1.map(e => e.clubId));
  const rest = entrants.filter(e => !inPot1.has(e.clubId)).sort(compare);
  return [pot1, rest.slice(0, 8), rest.slice(8, 16), rest.slice(16, 24)];
}

export interface UclDraw { groups: readonly (readonly UclEntrant[])[]; usedFallback: boolean }

export function drawUclGroups(pots: EntrantPots, seed: number): UclDraw {
  const all = pots.flat();
  if (pots.some(p => p.length !== 8) || new Set(all.map(e => e.clubId)).size !== 32) throw new Error('Invalid pots');
  const counts = new Map<LeagueId, number>();
  for (const e of all) counts.set(e.leagueId, (counts.get(e.leagueId) ?? 0) + 1);
  function attempt(relaxed: boolean): UclEntrant[][] | null {
    const rng = createRng(hashString(seed, relaxed ? 'relaxed' : 'strict'));
    const shuffled = pots.map((pot, i) => rng.fork(i).shuffle([...pot].sort(compare)));
    const groups = shuffled[0]!.map(e => [e]);
    let nodes = 0;
    function assign(potIndex: number, groupIndex: number, available: UclEntrant[]): boolean {
      if (++nodes > 100_000) return false;
      if (potIndex === 4) return true;
      if (groupIndex === 8) return assign(potIndex + 1, 0, potIndex + 1 === 4 ? [] : [...shuffled[potIndex + 1]!]);
      const group = groups[groupIndex]!;
      for (let i = 0; i < available.length; i++) {
        const candidate = available[i]!;
        const same = group.filter(e => e.leagueId === candidate.leagueId).length;
        if (same > 0 && !(relaxed && same === 1 && counts.get(candidate.leagueId) === 5)) continue;
        group.push(candidate);
        if (assign(potIndex, groupIndex + 1, available.filter((_, j) => i !== j))) return true;
        group.pop();
      }
      return false;
    }
    return assign(1, 0, [...shuffled[1]!]) ? groups : null;
  }
  const strict = attempt(false);
  if (strict) return { groups: strict, usedFallback: false };
  const relaxed = attempt(true);
  if (relaxed) return { groups: relaxed, usedFallback: true };
  throw new Error('UCL group draw failed within bounded search');
}

export function generateUcl(entrants: readonly UclEntrant[], season: number, careerSeed: number, holderId?: string): UclState {
  const seed = hashString(careerSeed, season, 'ucl');
  const pots = buildUclPots(entrants, holderId);
  const draw = drawUclGroups(pots, seed);
  const fixtures: MatchFixture[] = [];
  const groupWeeks = [5, 9, 11, 13, 17, 19] as const;
  const groups: UclGroup[] = draw.groups.map((group, index) => {
    const id = UCL_GROUP_IDS[index]!;
    const clubIds = group.map(e => e.clubId);
    const groupFixtures = doubleRoundRobin(clubIds, hashString(seed, id)).flatMap((round, roundIndex) =>
      round.map((match, pairing): MatchFixture => ({ id: 'ucl:' + season + ':' + id + ':' + (roundIndex + 1) + ':' + (pairing + 1),
        competitionId: 'ucl', competitionType: 'ucl', season, slot: 'B', dayIndex: getSlotDayIndex(groupWeeks[roundIndex]!, 'B'), ...match })));
    fixtures.push(...groupFixtures);
    return { id, clubIds, standings: clubIds.map(clubId => ({clubId, played:0, won:0, drawn:0, lost:0, goalsFor:0, goalsAgainst:0, goalDifference:0, points:0})), fixtureIds: groupFixtures.map(f => f.id) };
  });
  const knockoutPlans: KnockoutFixturePlan[] = [];
  const knockoutRounds: KnockoutRound[] = [];
  const group = (groupId: string, rank: 1 | 2): FixtureParticipant => ({ kind: 'group', groupId, rank });
  let pairs: [FixtureParticipant, FixtureParticipant][] = [];
  const offset = createRng(hashString(seed, 'r16')).int(1, 7);
  for (let i = 0; i < 8; i++) pairs.push([group(UCL_GROUP_IDS[(i + offset) % 8]!, 2), group(UCL_GROUP_IDS[i]!, 1)]);
  const rounds = [['round_of_16', 24, 26], ['quarter_final', 31, 33], ['semi_final', 35, 37], ['final', 39]] as const;
  for (const [id, ...weeks] of rounds) {
    const ids: string[] = [];
    const winners: FixtureParticipant[] = [];
    pairs.forEach(([a,b], i) => {
      const tieId = 'ucl:' + season + ':' + id + ':' + (i + 1);
      weeks.forEach((week, leg) => {
        const fixtureId = tieId + ':' + (leg + 1);
        knockoutPlans.push({ id: fixtureId, tieId, competitionId:'ucl', competitionType:'ucl', season, slot:'B',
          dayIndex:getSlotDayIndex(week,'B'), home: leg === 0 ? a : b, away: leg === 0 ? b : a, neutralFinal: id === 'final' });
        ids.push(fixtureId);
      });
      winners.push({ kind: 'winner', tieId });
    });
    knockoutRounds.push({ id, fixtureIds: ids, qualifiedClubIds: [] });
    pairs = [];
    for (let i = 0; i + 1 < winners.length; i += 2) pairs.push([winners[i]!, winners[i+1]!]);
  }
  const potIds: UclPots = [pots[0].map(e=>e.clubId), pots[1].map(e=>e.clubId), pots[2].map(e=>e.clubId), pots[3].map(e=>e.clubId)];
  return { season, pots: potIds, groups, fixtures, results: {}, knockoutRounds, knockoutPlans, winnerClubId: null };
}
