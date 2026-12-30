import type { RngProvider } from '../interfaces';
import { computeSectionAverages } from '../math/skills';
import type { CompetitionType } from '../types/enums';
import type { CompetitionDiscipline, Player } from '../types/player';
import type { SelectedPlayer } from './squadGuards';

export const YELLOW_THRESHOLDS: Readonly<Record<CompetitionType,number>>={league:5,cup:3,ucl:3};
export type CardEvent='yellow'|'second_yellow'|'direct_red';
export function emptyDiscipline(): CompetitionDiscipline {
  return {cumulativeYellows:0,seasonYellows:0,seasonReds:0,suspensionMatches:0,resetYellowsOnServe:false};
}
export function applyCard(player: Player,competition: CompetitionType,card: CardEvent,rng: RngProvider): Player {
  const old=player.discipline?.[competition]??emptyDiscipline();
  const next={...old};
  if(card==='yellow'){
    next.cumulativeYellows++;next.seasonYellows++;
    if(next.cumulativeYellows>=YELLOW_THRESHOLDS[competition]&&!next.resetYellowsOnServe){
      next.suspensionMatches++;next.resetYellowsOnServe=true;
    }
  }else if(card==='second_yellow'){
    next.seasonYellows++;next.seasonReds++;next.suspensionMatches++;
  }else{next.seasonReds++;next.suspensionMatches+=rng.chance(0.10)?3:2;}
  return {...player,discipline:{...player.discipline,[competition]:next}};
}
export function serveSuspension(player: Player,competition: CompetitionType): Player {
  const old=player.discipline?.[competition];
  if(!old||old.suspensionMatches<=0)return player;
  const next={...old,suspensionMatches:old.suspensionMatches-1};
  if(next.resetYellowsOnServe&&next.suspensionMatches===0){next.cumulativeYellows=0;next.resetYellowsOnServe=false;}
  return {...player,discipline:{...player.discipline,[competition]:next}};
}
export interface SubTracker {
  benchIds: readonly string[];
  usedInIds: readonly string[];
  usedOutIds: readonly string[];
  substitutions: number;
  windows: number;
  lastWindowMinute: number|null;
  extraTime: boolean;
}
export function createSubTracker(benchIds: readonly string[]): SubTracker {
  if(benchIds.length>9||new Set(benchIds).size!==benchIds.length)throw new Error('Invalid 9-player bench');
  return {benchIds:[...benchIds],usedInIds:[],usedOutIds:[],substitutions:0,windows:0,lastWindowMinute:null,extraTime:false};
}
export function startExtraTime(tracker: SubTracker): SubTracker {
  return tracker.extraTime?tracker:{...tracker,extraTime:true};
}
export type SubPhase='live'|'half_time'|'extra_time_interval';
export type SubResult={ok:true;tracker:SubTracker}|{ok:false;tracker:SubTracker;reason:string};
export function recordSubstitution(tracker: SubTracker,outId:string,inId:string,minute:number,phase:SubPhase='live'): SubResult {
  const fail=(reason:string):SubResult=>({ok:false,tracker,reason});
  const maxSubs=tracker.extraTime?6:5,maxWindows=tracker.extraTime?4:3;
  if(!Number.isSafeInteger(minute)||minute<0||minute>(tracker.extraTime?120:90))return fail('invalid_minute');
  if(outId===inId||!tracker.benchIds.includes(inId)||tracker.usedInIds.includes(inId)||tracker.usedOutIds.includes(outId))return fail('invalid_player');
  if(tracker.substitutions>=maxSubs)return fail('substitution_limit');
  const freeWindow=(minute===45)||(tracker.extraTime&&(minute===90||minute===91))||
    (phase==='half_time'&&minute===45)||(phase==='extra_time_interval'&&tracker.extraTime&&minute>=90&&minute<=91);
  const usesWindow=!freeWindow&&tracker.lastWindowMinute!==minute;
  if(usesWindow&&tracker.windows>=maxWindows)return fail('window_limit');
  return {ok:true,tracker:{...tracker,substitutions:tracker.substitutions+1,windows:tracker.windows+(usesWindow?1:0),
    lastWindowMinute:usesWindow?minute:tracker.lastWindowMinute,usedInIds:[...tracker.usedInIds,inId],usedOutIds:[...tracker.usedOutIds,outId]}};
}

/** If no keeper can come off the bench, select the best available outfield goalkeeper by raw GK skills. */
export function forceOutfieldGoalkeeperSwap(xi: readonly SelectedPlayer[], unavailableGkId: string, availableBench: readonly Player[]): { xi: SelectedPlayer[]; goalkeeperId: string|null } {
  const injured=xi.find(s=>s.player.id===unavailableGkId&&s.slotPosition==='GK');
  if(!injured||availableBench.some(p=>p.primaryPosition==='GK'))return {xi:[...xi],goalkeeperId:null};
  const remaining=xi.filter(s=>s.player.id!==unavailableGkId);
  const chosen=[...remaining].sort((a,b)=>computeSectionAverages(b.player.skills).goalkeeping-computeSectionAverages(a.player.skills).goalkeeping||
    (a.player.id<b.player.id?-1:a.player.id>b.player.id?1:0))[0];
  return {xi:remaining.map(s=>s===chosen?{...s,slotPosition:'GK'}:s),goalkeeperId:chosen?.player.id??null};
}
