import { dayIndexToUtcDate, getSeasonLength, isTransferWindowOpen } from '../calendar';
import type { RngProvider } from '../interfaces';
import type { Club } from '../types/club';
import type { Player, LoanContract } from '../types/player';
import type { TransferOffer, WorldState } from '../types/world';
import { countSquadGoalkeepers, markRecentlySigned, removeSquadPlayer, MIN_GOALKEEPERS, recentlySignedLock, SQUAD_MAX, SQUAD_MIN } from './squadGuards';

export const RELEASE_CLAUSES_ENABLED = false;
export const LOAN_DURATION_YEARS = 1;
export const LOAN_BORROWER_WAGE_SHARE = 1;
export const LOAN_BORROWER_INSURANCE_SHARE = 1;

export function getCareerAbsoluteDay(state: Pick<WorldState,'calendar'>): number {
  const {season,utcYear,dayIndex}=state.calendar;
  let days=dayIndex;
  for(let i=1;i<season;i++)days+=getSeasonLength(utcYear-i);
  return days;
}

export function canLoanPlayer(player: Player, startYear: number, dayIndex: number): boolean {
  if (player.contract.loan || player.contract.hasPendingTransfer || !isTransferWindowOpen(startYear,dayIndex)) return false;
  const month=dayIndexToUtcDate(startYear,dayIndex).month;
  // A June expiry after the next July return must be >=12 months away;
  // a next January return requires the expiry in the following June (>=18 months).
  const minimumExpiry = month===1 ? startYear+3 : startYear+2;
  return player.contract.expiresJuneYear>=minimumExpiry;
}

export function createLoanContract(player: Player, toClubId: string, season: number, startYear: number, dayIndex: number): LoanContract | null {
  if (!player.clubId||player.clubId===toClubId||!canLoanPlayer(player,startYear,dayIndex))return null;
  const month=dayIndexToUtcDate(startYear,dayIndex).month;
  return {fromClubId:player.clubId,toClubId,returnSeason:season+1,returnSlot:month===1?'B':'A'};
}

export function isLoanParentOpponent(player: Player, opponentClubId: string): boolean {
  return player.contract.loan?.fromClubId===opponentClubId;
}
export function canMakeBosmanOffer(player: Player, startYear: number, dayIndex: number): boolean {
  const {month}=dayIndexToUtcDate(startYear,dayIndex);
  return !player.contract.loan&&!player.contract.hasPendingTransfer&&month>=1&&month<=6&&player.contract.expiresJuneYear===startYear+1;
}

function debtLocked(club: Club): boolean { return club.cash<0||club.debtSeasons>0; }
function clubCanBuy(state: WorldState,buyer: Club,player: Player,kind: TransferOffer['kind']): boolean {
  if(buyer.squadIds.length>=SQUAD_MAX)return false;
  if(!debtLocked(buyer))return true;
  return (kind==='free_agent'||kind==='scout_pool')&&player.primaryPosition==='GK'&&countSquadGoalkeepers(buyer,state.players)<MIN_GOALKEEPERS;
}
export function canSubmitTransferOffer(state: WorldState, offer: TransferOffer): boolean {
  const buyer=state.clubs[offer.toClubId], player=state.players[offer.playerId];
  if(!buyer||!player||buyer.id===player.clubId||!clubCanBuy(state,buyer,player,offer.kind))return false;
  if([offer.fee,offer.wage,offer.signingBonus].some(v=>!Number.isFinite(v)||v<0))return false;
  const day=state.calendar.dayIndex,year=state.calendar.utcYear;
  if(offer.expiresDayIndex<day||offer.createdDayIndex>day)return false;
  if(offer.kind==='free_agent')return offer.fee===0&&state.freeAgentIds.includes(player.id)&&player.clubId===null;
  if(offer.kind==='scout_pool')return offer.fee===0&&state.scoutPoolIds.includes(player.id)&&player.clubId===null&&player.portrait.isPortraitRevealed;
  if(offer.kind==='bosman')return offer.fee===0&&canMakeBosmanOffer(player,year,day);
  if(!isTransferWindowOpen(year,day)||!player.clubId||player.contract.loan||player.contract.hasPendingTransfer||offer.fromClubId!==player.clubId)return false;
  const seller=state.clubs[player.clubId];
  if(!seller||!seller.squadIds.includes(player.id)||seller.squadIds.length<=SQUAD_MIN||
    (player.primaryPosition==='GK'&&countSquadGoalkeepers(seller,state.players)<=MIN_GOALKEEPERS))return false;
  if(recentlySignedLock(player,getCareerAbsoluteDay(state),{severeDebt:seller.cash<0&&seller.debtSeasons>0}))return false;
  return offer.kind==='transfer'||canLoanPlayer(player,year,day);
}

export function executeTransferOffer(state: WorldState,offer: TransferOffer): WorldState|null {
  if(!canSubmitTransferOffer(state,offer))return null;
  const p=state.players[offer.playerId]!,buyer=state.clubs[offer.toClubId]!;
  if(offer.kind==='bosman'){
    if(buyer.cash<offer.signingBonus)return null;
    return {...state,players:{...state.players,[p.id]:{...p,contract:{...p.contract,hasPendingTransfer:true}}}};
  }
  const cost=offer.fee+offer.signingBonus;
  if(cost>Math.max(0,buyer.cash))return null;
  const seller=p.clubId?state.clubs[p.clubId]:undefined;
  const incoming: Player={...p,clubId:buyer.id,contract:{...p.contract,hasPendingTransfer:false}};
  if(offer.kind==='loan'){
    const loan=createLoanContract(p,buyer.id,state.calendar.season,state.calendar.utcYear,state.calendar.dayIndex);
    if(!loan)return null;
    incoming.contract={...incoming.contract,loan};
  }else{
    incoming.contract={...incoming.contract,wage:offer.wage,signingBonus:offer.signingBonus,expiresJuneYear:offer.expiresJuneYear,isOnFarewellContract:false};
    delete incoming.contract.loan;delete incoming.contract.farewellEndSeason;
  }
  const locked=offer.kind==='free_agent'||offer.kind==='scout_pool'?markRecentlySigned(incoming,getCareerAbsoluteDay(state)):incoming;
  const clubs={...state.clubs,[buyer.id]:{...buyer,cash:buyer.cash-cost,squadIds:[...buyer.squadIds,p.id]}};
  clubs[buyer.id]!.currentMonthAccrued={...buyer.currentMonthAccrued,transferExpenses:buyer.currentMonthAccrued.transferExpenses+offer.fee,signingBonuses:buyer.currentMonthAccrued.signingBonuses+offer.signingBonus};
  if(seller)clubs[seller.id]={...removeSquadPlayer(seller,p.id),cash:seller.cash+offer.fee,currentMonthAccrued:{...seller.currentMonthAccrued,income:seller.currentMonthAccrued.income+offer.fee}};
  const freeAgents={...state.freeAgents};delete freeAgents[p.id];
  return {...state,clubs,players:{...state.players,[p.id]:locked},freeAgents,
    freeAgentIds:state.freeAgentIds.filter(id=>id!==p.id),scoutPoolIds:state.scoutPoolIds.filter(id=>id!==p.id)};
}

/** Resolve one winner per player per career day, with stable IDs and an isolated seeded tie-break. */
export function resolveEndOfDayOffers(state: WorldState,rng: RngProvider): WorldState {
  const dayKey=state.calendar.season+':'+state.calendar.dayIndex;
  if(state.lastOffersResolvedDay===dayKey)return state;
  let next={...state,offers:{...state.offers}};
  const groups=new Map<string,TransferOffer[]>();
  for(const offer of Object.values(state.offers)){
    if(offer.status!=='pending')continue;
    if(offer.expiresDayIndex<state.calendar.dayIndex){next.offers[offer.id]={...offer,status:'expired'};continue;}
    if(offer.createdDayIndex>state.calendar.dayIndex)continue;
    if(offer.fromClubId===state.playerClubId&&offer.sellerApproved!==true)continue;
    const list=groups.get(offer.playerId)??[];list.push(offer);groups.set(offer.playerId,list);
  }
  for(const id of [...groups.keys()].sort()){
    const list=groups.get(id)!;
    const cashPending=list.some(o=>o.kind==='transfer'&&canSubmitTransferOffer(next,o));
    const stream=rng.fork('offers:'+dayKey+':'+id);
    const weighted=stream.shuffle([...list].sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0))
      .sort((a,b)=>b.fee-a.fee||b.wage-a.wage||b.signingBonus-a.signingBonus);
    let winner: string|undefined;
    for(const offer of weighted){
      if(offer.kind==='bosman'&&cashPending)continue;
      const updated=executeTransferOffer(next,offer);
      if(updated){next={...updated,offers:{...next.offers}};winner=offer.id;break;}
    }
    for(const offer of list)next.offers[offer.id]={...offer,status:offer.id===winner?'accepted':'rejected'};
  }
  return {...next,lastOffersResolvedDay:dayKey};
}

/** Complete accepted January–June pre-contracts on July 1, exactly once within rollover. */
export function completeBosmanTransfers(state: WorldState): void {
  for (const offer of Object.values(state.offers).filter(o=>o.kind==='bosman'&&o.status==='accepted').sort((a,b)=>a.id.localeCompare(b.id))) {
    const p=state.players[offer.playerId], buyer=state.clubs[offer.toClubId];
    if(!p?.contract.hasPendingTransfer||p.clubId!==offer.fromClubId||p.contract.expiresJuneYear>state.calendar.utcYear+1)continue;
    const seller=p.clubId?state.clubs[p.clubId]:undefined;
    if(!buyer||!seller||buyer.cash<offer.signingBonus||debtLocked(buyer)||buyer.squadIds.length>=SQUAD_MAX||
       seller.squadIds.length<=SQUAD_MIN||(p.primaryPosition==='GK'&&countSquadGoalkeepers(seller,state.players)<=MIN_GOALKEEPERS)||p.contract.isOnFarewellContract){
      p.contract.hasPendingTransfer=false;offer.status='rejected';continue;
    }
    state.clubs[seller.id]=removeSquadPlayer(seller,p.id);
    buyer.squadIds.push(p.id);buyer.cash-=offer.signingBonus;buyer.currentMonthAccrued.signingBonuses+=offer.signingBonus;
    p.clubId=buyer.id;p.contract={...p.contract,wage:offer.wage,signingBonus:offer.signingBonus,expiresJuneYear:offer.expiresJuneYear,hasPendingTransfer:false,isOnFarewellContract:false};
  }
}
