import { FORMATIONS } from '../config/formations';
import type { RngProvider } from '../interfaces';
import { calculateEffectiveOVR, calculateOVR } from '../math/ovr';
import { estimateAnnualWage } from '../math/valuation';
import type { Club } from '../types/club';
import type { Position } from '../types/enums';
import type { MatchFixture } from '../types/match';
import type { Player } from '../types/player';
import type { WorldState } from '../types/world';
import { createFictionalPlayer } from './worldInit';

export const SQUAD_MIN = 18;
export const SQUAD_MAX = 28;
export const MIN_GOALKEEPERS = 3;
export const RECENTLY_SIGNED_LOCK_DAYS = 183;
export const BENCH_MAX = 9;

export function isClubMember(player: Player, clubId: string): boolean {
  return player.contract.loan ? player.contract.loan.toClubId === clubId : player.clubId === clubId;
}
export function countSquadGoalkeepers(club: Club, players: Readonly<Record<string, Player>>): number {
  return [...new Set(club.squadIds)].filter(id => {
    const p = players[id]; return p?.primaryPosition === 'GK' && isClubMember(p,club.id);
  }).length;
}
export function validateSquad(club: Club, players: Readonly<Record<string,Player>>): { valid: boolean; size: number; goalkeepers: number } {
  const size = new Set(club.squadIds).size;
  const goalkeepers = countSquadGoalkeepers(club,players);
  return { valid: size===club.squadIds.length && size>=SQUAD_MIN && size<=SQUAD_MAX && goalkeepers>=MIN_GOALKEEPERS &&
    club.squadIds.every(id=>players[id]!==undefined && isClubMember(players[id]!,club.id)), size, goalkeepers };
}
/** Remove a departing player and any saved assignments that would reference them. */
export function removeSquadPlayer(club: Club, playerId: string): Club {
  const next = { ...club, squadIds: club.squadIds.filter(id => id !== playerId),
    teamRoles: { ...club.teamRoles }, individualFocusMap: { ...club.individualFocusMap } };
  for (const role of Object.keys(next.teamRoles) as (keyof Club['teamRoles'])[])
    if (next.teamRoles[role] === playerId) next.teamRoles[role] = null;
  delete next.individualFocusMap[playerId];
  if (next.tactics?.startingXI.some(slot => slot.playerId === playerId) || next.tactics?.benchIds.includes(playerId))
    delete next.tactics;
  return next;
}
export function recentlySignedLock(player: Player, absoluteDayIndex: number, exceptions: { severeDebt?: boolean; goalkeeperCrisis?: boolean } = {}): boolean {
  return !(exceptions.severeDebt || exceptions.goalkeeperCrisis) && player.recentlySignedUntilDay !== undefined && absoluteDayIndex < player.recentlySignedUntilDay;
}
export function markRecentlySigned(player: Player, absoluteDayIndex: number): Player {
  return { ...player, recentlySignedUntilDay: absoluteDayIndex + RECENTLY_SIGNED_LOCK_DAYS };
}
export function spawnCrisisGoalkeeper(state: WorldState, clubId: string, rng: RngProvider): { state: WorldState; spawnedId: string | null } {
  const club=state.clubs[clubId];
  if (!club || countSquadGoalkeepers(club,state.players)>=MIN_GOALKEEPERS || club.squadIds.length>=SQUAD_MAX) return {state,spawnedId:null};
  if (club.academyIds.some(id=>state.players[id]?.primaryPosition==='GK')) return {state,spawnedId:null};
  const debtLock=club.cash<0||club.debtSeasons>0;
  if (state.freeAgentIds.length>0 && !debtLock) return {state,spawnedId:null};
  let n=1,id='crisis-gk:'+clubId+':'+state.calendar.season+':'+n;
  while (Object.hasOwn(state.players,id)) id='crisis-gk:'+clubId+':'+state.calendar.season+':'+(++n);
  const local=rng.fork(id);
  const reference=club.squadIds.map(id=>state.players[id]).find(p=>p!==undefined);
  const player=createFictionalPlayer({id,clubId,nationality:reference?.nationality??'IRN',regionBucket:reference?.portrait.regionBucket??'IRN_WEST_ASIA',
    position:'GK',age:local.int(20,30),rating:local.int(60,65),uniformSkills:true,startYear:state.calendar.utcYear,contractYears:1},local);
  player.contract.wage=estimateAnnualWage(60);
  return {state:{...state,players:{...state.players,[id]:player},clubs:{...state.clubs,[clubId]:{...club,squadIds:[...club.squadIds,id]}}},spawnedId:id};
}

export interface SelectedPlayer { player: Player; slotPosition: Position }
export type LineupIssueCode = 'wrong_xi_size'|'bench_limit'|'duplicate_player'|'not_in_squad'|'injured'|'suspended'|'loaned_vs_parent'|'missing_goalkeeper'|'club_not_in_fixture';
export interface LineupIssue { code: LineupIssueCode; playerId?: string }
function eligibility(club: Club,p: Player,fixture: MatchFixture): LineupIssueCode | null {
  if (!club.squadIds.includes(p.id)||!isClubMember(p,club.id)) return 'not_in_squad';
  if (p.injury && p.injury.recoveryDayIndex>fixture.dayIndex) return 'injured';
  if ((p.discipline?.[fixture.competitionType]?.suspensionMatches??0)>0) return 'suspended';
  const opponent=fixture.homeClubId===club.id?fixture.awayClubId:fixture.homeClubId;
  if(p.contract.loan?.fromClubId===opponent)return 'loaned_vs_parent';
  return null;
}
export function validatePreKickoff(club: Club, xi: readonly SelectedPlayer[], bench: readonly Player[], fixture: MatchFixture): { valid: boolean; issues: LineupIssue[] } {
  const issues: LineupIssue[]=[];
  if (fixture.homeClubId!==club.id&&fixture.awayClubId!==club.id) issues.push({code:'club_not_in_fixture'});
  if(xi.length!==11)issues.push({code:'wrong_xi_size'});
  if(bench.length>BENCH_MAX)issues.push({code:'bench_limit'});
  if(xi.filter(s=>s.slotPosition==='GK'&&s.player.primaryPosition==='GK').length!==1||xi.filter(s=>s.slotPosition==='GK').length!==1)issues.push({code:'missing_goalkeeper'});
  const seen=new Set<string>();
  for (const p of [...xi.map(s=>s.player),...bench]){
    if(seen.has(p.id))issues.push({code:'duplicate_player',playerId:p.id});seen.add(p.id);
    const code=eligibility(club,p,fixture);if(code)issues.push({code,playerId:p.id});
  }
  return {valid:issues.length===0,issues};
}
export function autoFixLineup(club: Club, xi: readonly SelectedPlayer[], bench: readonly Player[], fixture: MatchFixture, players: Readonly<Record<string,Player>>): { xi: SelectedPlayer[]; bench: Player[]; valid: boolean; issues: LineupIssue[] } {
  const available=[...new Set(club.squadIds)].flatMap(id=>{const p=players[id];return p&&!eligibility(club,p,fixture)?[p]:[];});
  const positions=xi.length===11&&xi.filter(s=>s.slotPosition==='GK').length===1?xi.map(s=>s.slotPosition):FORMATIONS['4-4-2-flat'].slots.map(s=>s.position);
  const used=new Set<string>(); const picked: SelectedPlayer[]=[];
  for(const [index,pos] of positions.entries()){
    const current=xi[index]?.player;
    const pool=available.filter(p=>!used.has(p.id)&&(pos!=='GK'||p.primaryPosition==='GK'));
    // Keep an eligible existing selection, but reserve a natural goalkeeper for the GK slot.
    const goalkeeperStillNeeded=pos!=='GK'&&!picked.some(s=>s.slotPosition==='GK');
    const eligible=pool.filter(p=>!goalkeeperStillNeeded||p.primaryPosition!=='GK'||pool.filter(q=>q.primaryPosition==='GK').length>1);
    const chosen=eligible.find(p=>p.id===current?.id)??eligible.sort((a,b)=>calculateEffectiveOVR(b,pos).ovr-calculateEffectiveOVR(a,pos).ovr||(a.id<b.id?-1:a.id>b.id?1:0))[0];
    if(chosen){used.add(chosen.id);picked.push({player:chosen,slotPosition:pos});}
  }
  const remaining=available.filter(p=>!used.has(p.id));
  const preferred=remaining.filter(p=>bench.some(b=>b.id===p.id));
  const other=remaining.filter(p=>!preferred.includes(p)).sort((a,b)=>calculateOVR(b.skills,b.primaryPosition)-calculateOVR(a.skills,a.primaryPosition)||(a.id<b.id?-1:1));
  const fixedBench=[...preferred,...other].slice(0,BENCH_MAX);
  const checked=validatePreKickoff(club,picked,fixedBench,fixture);
  return {xi:picked,bench:fixedBench,...checked};
}
