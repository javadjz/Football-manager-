import { SCOUTING_LEVELS } from '../config/staff';
import { calculateOVR } from '../math/ovr';
import { POSITIONS } from '../types/enums';
import { createFictionalPlayer } from './worldInit';
import { chooseTalentName, normalizeTalentName } from './talentNames';
import { clampSkill } from '../math/skills';
import { spendFromScoutingBudget } from '../math/opex';
import { createRng, hashString } from '../rng';
import type { Club, ScoutMission, StaffDepartment, StaffLevel } from '../types/club';
import type { Player } from '../types/player';
import type { WorldState } from '../types/world';
import { countSquadGoalkeepers, markRecentlySigned, MIN_GOALKEEPERS, SQUAD_MAX } from './squadGuards';
import { getCareerAbsoluteDay } from './transfersLoans';

export const SCOUT_MISSION_COST = 0.20;
export const SCOUT_MISSION_DAYS = 14;
export const LOCKED_MISSION_REFUND_RATE = 0.50;

type MissionStartResult =
  | {ok:true;state:WorldState;missionId:string}
  | {ok:false;state:WorldState;reason:'unknown_club'|'unknown_country'|'slots_full'|'insufficient_budget'|'debt'};

function refund(club: Club, restrictedPaid: number, cashPaid: number, fraction: number): Club {
  return {...club,restrictedScoutingBudget:club.restrictedScoutingBudget+restrictedPaid*fraction,cash:club.cash+cashPaid*fraction};
}
export function startScoutMission(club: Club,countryCode: string,state: WorldState): MissionStartResult {
  const current=state.clubs[club.id];
  if(!current)return {ok:false,state,reason:'unknown_club'};
  if(current.cash<0||current.debtSeasons>0)return {ok:false,state,reason:'debt'};
  const country=state.scoutCountries[countryCode];
  if(!country)return {ok:false,state,reason:'unknown_country'};
  const slots=SCOUTING_LEVELS[current.staffLevels.scouting].concurrentSlots;
  const occupied=new Set(current.activeScoutMissions.map(m=>m.slotIndex));
  let slotIndex=0;
  while(slotIndex<slots&&occupied.has(slotIndex))slotIndex++;
  if(slotIndex>=slots)return {ok:false,state,reason:'slots_full'};
  const spend=spendFromScoutingBudget(current,SCOUT_MISSION_COST);
  if(!spend.success)return {ok:false,state,reason:'insufficient_budget'};
  const day=getCareerAbsoluteDay(state);
  const baseId='scout:'+hashString(state.careerSeed,club.id,countryCode,day,slotIndex);
  let id=baseId, suffix=1;
  while(current.activeScoutMissions.some(m=>m.id===id))id=baseId+':'+suffix++;
  const mission: ScoutMission={id,countryCode,regionBucket:country.regionBucket,lockedSlot:false,slotIndex,
    startedDayIndex:day,completionDayIndex:day+SCOUT_MISSION_DAYS,cost:SCOUT_MISSION_COST,
    restrictedPaid:spend.paidFromRestricted,cashPaid:spend.paidFromCash};
  return {ok:true,missionId:id,state:{...state,clubs:{...state.clubs,[club.id]:{...spend.club,activeScoutMissions:[...current.activeScoutMissions,mission]}}}};
}

/** Downgrades are immediate, with no build-cost refund. Existing missions retain their completion day. */
export function downgradeStaffLevel(club: Club,dept: StaffDepartment,newLvl: StaffLevel): Club {
  if(newLvl>=club.staffLevels[dept]||newLvl<1)throw new RangeError('Must choose a lower staff level');
  const staffLevels={...club.staffLevels,[dept]:newLvl};
  if(dept!=='scouting')return {...club,staffLevels};
  const slots=SCOUTING_LEVELS[newLvl].concurrentSlots;
  const ordered=[...club.activeScoutMissions].sort((a,b)=>a.slotIndex-b.slotIndex||a.startedDayIndex-b.startedDayIndex||(a.id<b.id?-1:a.id>b.id?1:0));
  return {...club,staffLevels,activeScoutMissions:ordered.map((m,slotIndex)=>({...m,slotIndex,lockedSlot:slotIndex>=slots}))};
}
export function cancelLockedMission(club: Club,missionId: string,absoluteDayIndex: number, restrictedExpired = false): {club:Club; refund:number; cancelled:boolean} {
  const mission=club.activeScoutMissions.find(m=>m.id===missionId&&m.lockedSlot);
  if(!mission)return {club,refund:0,cancelled:false};
  const duration=mission.completionDayIndex-mission.startedDayIndex;
  if(duration<=0)throw new Error('Invalid mission duration');
  const remaining=Math.max(0,Math.min(duration,mission.completionDayIndex-absoluteDayIndex));
  const fraction=LOCKED_MISSION_REFUND_RATE*remaining/duration;
  const updated=refund(club,restrictedExpired?0:mission.restrictedPaid,mission.cashPaid,fraction);
  return {club:{...updated,activeScoutMissions:club.activeScoutMissions.filter(m=>m.id!==missionId)},refund:(mission.cashPaid+(restrictedExpired?0:mission.restrictedPaid))*fraction,cancelled:true};
}
export function revealScoutedPlayer(player: Player): Player {
  return {...player,portrait:{...player.portrait,isPortraitRevealed:true,
    portraitCatalogId:player.portrait.portraitCatalogId??(player.portrait.portraitType==='fictional'?'catalog-v1:'+player.id:'real:'+player.id)}};
}
/**
 * Complete a paid mission. Existing legacy/recycled prospects are used first.
 * Only discovered players are materialized. Each country has its own persistent
 * sequence, independent of match RNG, other countries and mission slot order.
 * The caller owns a private working state.
 */
export function discoverScoutTalent(state: WorldState, countryCode: string, day: number): Player {
  const country=state.scoutCountries[countryCode];
  if(!country)throw Error('Unknown scouting country: '+countryCode);
  const discovered=new Set(country.scoutedPlayerIds);
  const existingId=state.scoutPoolIds.find(id=>state.players[id]?.nationality===countryCode&&!discovered.has(id));
  let player: Player;
  if(existingId){
    player=state.players[existingId]!;
  }else{
    let serial=country.generatedTalentCount??0;
    if(!Number.isSafeInteger(serial)||serial<0)throw Error('Invalid talent sequence');
    let id: string;
    do{
      if(serial===Number.MAX_SAFE_INTEGER)throw Error('Talent sequence exhausted');
      id='talent:'+countryCode+':'+(++serial);
    }while(state.players[id]||discovered.has(id) || state.players['regen:'+id+':1']);
    const stream=createRng(hashString(state.careerSeed,'talent-v1',countryCode,serial));
    const clubs=Object.values(state.clubs).sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0);
    const origin=stream.fork('origin').pick(clubs);
    // Keep the original developmental rating and potential bands, with ~13.5% keepers.
    const position=stream.fork('position').chance(0.135)?'GK':stream.fork('outfield').pick(POSITIONS.slice(1));
    player=createFictionalPlayer({id,clubId:origin.id,nationality:countryCode,regionBucket:country.regionBucket,
      position,age:16,rating:stream.fork('rating').int(46,68),startYear:state.calendar.utcYear},stream.fork('attributes'));
    const usedNames=new Set(Object.values(state.players).map(p=>normalizeTalentName(p.name)));
    player.name=chooseTalentName(countryCode,country.regionBucket,stream.fork('name'),usedNames);
    player.potential=Math.min(96,calculateOVR(player.skills,position)+stream.fork('potential').int(8,28));
    player.clubId=null;
    player.portrait={portraitType:'fictional',regionBucket:country.regionBucket,isPortraitRevealed:false,
      portraitCatalogId:'catalog-v1:'+state.careerSeed+':'+id};
    country.generatedTalentCount=serial;
    state.scoutPoolIds=[...state.scoutPoolIds,id];
    state.ovrDriftBaseline={...state.ovrDriftBaseline,[id]:calculateOVR(player.skills,position)};
  }
  const revealed=revealScoutedPlayer(player);
  state.players[revealed.id]=revealed;
  country.scoutedPlayerIds.push(revealed.id);
  country.lastScoutedDayIndex=day;
  return revealed;
}

export function getAcademyPromotionQueue(club: Club,players: Readonly<Record<string,Player>>): string[] {
  return [...new Set(club.academyIds)].filter(id=>(players[id]?.age??0)>=21).sort();
}
export function resolveAcademyDecision(state: WorldState,clubId:string,playerId:string,decision:'promote'|'release'): WorldState {
  const club=state.clubs[clubId],player=state.players[playerId];
  if(!club||!player||!club.academyIds.includes(playerId)||player.age<16)throw new Error('Player is not in academy');
  const academyIds=club.academyIds.filter(id=>id!==playerId);
  if(decision==='promote'){
    const crisis=player.primaryPosition==='GK'&&countSquadGoalkeepers(club,state.players)<MIN_GOALKEEPERS;
    if(club.squadIds.length>=SQUAD_MAX||((club.cash<0||club.debtSeasons>0)&&!crisis))throw new Error('Promotion blocked by squad cap or debt');
    const promoted=markRecentlySigned({...player,clubId},getCareerAbsoluteDay(state));
    return {...state,academyQueue:state.academyQueue?.filter(id=>id!==playerId),clubs:{...state.clubs,[clubId]:{...club,academyIds,squadIds:[...club.squadIds,playerId]}},players:{...state.players,[playerId]:promoted}};
  }
  const entry={playerId,releasedDayIndex:state.calendar.dayIndex,releasedSeason:state.calendar.season};
  return {...state,academyQueue:state.academyQueue?.filter(id=>id!==playerId),clubs:{...state.clubs,[clubId]:{...club,academyIds}},players:{...state.players,[playerId]:{...player,clubId:null}},
    freeAgentIds:[...state.freeAgentIds,playerId],freeAgents:{...state.freeAgents,[playerId]:entry}};
}

/** Deterministic noisy report, stable within a career at a given scouting level. */
export function scoutedPotentialEstimate(state: WorldState, player: Player): number {
  const error=SCOUTING_LEVELS[state.clubs[state.playerClubId]!.staffLevels.scouting].potentialError;
  const rng=createRng(hashString(state.careerSeed,player.id,'profile_scout_estimate'));
  return clampSkill(player.potential+rng.int(-error,error));
}
export function scoutedPotentialBand(state: WorldState, player: Player): readonly [number,number] {
  const error=SCOUTING_LEVELS[state.clubs[state.playerClubId]!.staffLevels.scouting].potentialError, estimate=scoutedPotentialEstimate(state,player);
  return [clampSkill(estimate-error),clampSkill(estimate+error)];
}
