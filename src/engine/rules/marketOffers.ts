import { calculateOVR } from '../math/ovr';
import { calculateAskingPrice, calculateMarketValue, estimateAnnualWage, signingBonus } from '../math/valuation';
import { remainingContractYears } from './playerProfileActions';
import { canSubmitTransferOffer, getCareerAbsoluteDay } from './transfersLoans';
import { getSeasonLength } from '../calendar';
import { npcBid } from '../ai/npcTransfers';
import type { Player, TransferOffer, WorldState } from '../types';

export function releasedAgeDays(state: WorldState, id: string): number {
  const entry=state.freeAgents[id]; if(!entry) return 0;
  let day=entry.releasedDayIndex;
  for(let season=1;season<entry.releasedSeason;season++)day+=getSeasonLength(state.calendar.utcYear+season-state.calendar.season);
  return Math.max(0,getCareerAbsoluteDay(state)-day);
}
export function marketOffer(state: WorldState, player: Player, kind: TransferOffer['kind'], terms?: { fee: number; wage: number; years: number }): TransferOffer {
  const {season,dayIndex,utcYear}=state.calendar, ovr=calculateOVR(player.skills,player.primaryPosition);
  const wage=kind==='loan'?player.contract.wage:terms?.wage??Math.max(player.contract.wage,estimateAnnualWage(ovr));
  const mv=calculateMarketValue({age:player.age,ovr,potential:player.potential,position:player.primaryPosition,contractYearsRemaining:remainingContractYears(state,player)});
  const fee=kind==='transfer'?terms?.fee??calculateAskingPrice(mv,{farewell:player.contract.isOnFarewellContract}):0;
  const years=terms?.years??3;
  return {id:[season,dayIndex,state.playerClubId,player.id,kind].join(':'),playerId:player.id,fromClubId:player.clubId,toClubId:state.playerClubId,kind,
    fee,wage,signingBonus:kind==='loan'?0:signingBonus(wage,kind==='bosman'?'bosman':'transfer'),expiresJuneYear:kind==='loan'?player.contract.expiresJuneYear:utcYear+years+(kind==='bosman'?1:0),
    createdDayIndex:dayIndex,expiresDayIndex:dayIndex,status:'pending'};
}
export function submitMarketOffer(state: WorldState, offer: TransferOffer) {
  if(offer.toClubId!==state.playerClubId||!canSubmitTransferOffer(state,offer)||offer.fee+offer.signingBonus>Math.max(0,state.clubs[offer.toClubId]!.cash))throw Error('Offer blocked by window, debt, budget or squad rules');
  if(offer.kind!=='loan'&&(!Number.isInteger(offer.expiresJuneYear)||offer.expiresJuneYear<=state.calendar.utcYear||offer.expiresJuneYear>state.calendar.utcYear+6))throw Error('Invalid contract duration');
  if(Object.values(state.offers).some(o=>o.id!==offer.id&&o.playerId===offer.playerId&&o.toClubId===state.playerClubId&&o.status==='pending'))throw Error('Another offer is pending');
  state.offers[offer.id]=offer;
  return state;
}
export function decideMarketOffer(state: WorldState, id: string, decision: 'accept'|'reject'|'counter', fee?:number) {
  const offer=state.offers[id]; if(!offer||offer.status!=='pending'||(offer.toClubId!==state.playerClubId&&offer.fromClubId!==state.playerClubId))throw Error('Offer unavailable');
  if(decision==='reject'){offer.status=offer.fromClubId===state.playerClubId?'rejected':'withdrawn';return state;}
  if(decision==='accept'&&offer.fromClubId!==state.playerClubId)throw Error('Only seller may accept');
  if(decision==='counter'){
    if(offer.kind!=='transfer'||fee===undefined||!Number.isFinite(fee)||fee<0)throw Error('Invalid counter offer');
    if(offer.fromClubId===state.playerClubId){
      const buyer=state.clubs[offer.toClubId]!,p=state.players[offer.playerId]!;
      const willingness=npcBid(state,buyer,p,'transfer',0);
      if(!willingness||fee>willingness.fee*1.1){offer.status='rejected';return state;}
    }
    offer.fee=fee;
  }
  if(!canSubmitTransferOffer(state,offer)||offer.fee+offer.signingBonus>Math.max(0,state.clubs[offer.toClubId]!.cash))throw Error('Offer no longer eligible');
  if(offer.fromClubId===state.playerClubId)offer.sellerApproved=true;
  return state;
}
