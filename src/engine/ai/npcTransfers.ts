import { getClubStars } from '../math/opex';
import { calculateOVR } from '../math/ovr';
import { calculateMarketValue, estimateAnnualWage, signingBonus } from '../math/valuation';
import { dayIndexToUtcDate } from '../calendar';
import { canSubmitTransferOffer, getCareerAbsoluteDay } from '../rules/transfersLoans';
import { recentlySignedLock, countSquadGoalkeepers } from '../rules/squadGuards';
import type { Club, Player, TransferOffer, WorldState } from '../types';

export function targetOvrBand(c: Club): readonly [number, number] {
  const stars = getClubStars(c.reputation);
  return [48 + stars * 5, Math.min(99, 67 + stars * 6)];
}
export function npcCanSell(s: WorldState, c: Club, p: Player) {
  const ovr = calculateOVR(p.skills, p.primaryPosition);
  return (
    !c.isPlayerClub &&
    c.squadIds.includes(p.id) &&
    !p.contract.loan &&
    !p.contract.hasPendingTransfer &&
    c.squadIds.length > 18 &&
    (p.primaryPosition !== 'GK' || countSquadGoalkeepers(c, s.players) > 3) &&
    !recentlySignedLock(p, getCareerAbsoluteDay(s)) &&
    ovr < 95 &&
    (c.cash < 0 ||
      c.debtSeasons > 0 ||
      ovr < targetOvrBand(c)[0] ||
      c.squadIds.length > 23 ||
      p.contract.expiresJuneYear === s.calendar.utcYear + 1)
  );
}
export function npcBid(
  s: WorldState,
  buyer: Club,
  p: Player,
  kind: 'transfer' | 'loan' | 'bosman' | 'free_agent',
  apps: number,
): TransferOffer | null {
  if (
    buyer.isPlayerClub ||
    buyer.cash < 0 ||
    buyer.debtSeasons > 0 ||
    p.contract.hasPendingTransfer ||
    p.contract.loan ||
    p.contract.isOnFarewellContract
  )
    return null;
  const { dayIndex, utcYear, season } = s.calendar;
  const ovr = calculateOVR(p.skills, p.primaryPosition),
    [low, high] = targetOvrBand(buyer);
  if (ovr < low || ovr > high) return null;
  const seller = p.clubId ? s.clubs[p.clubId] : undefined;
  if (
    kind !== 'free_agent' &&
    (!seller ||
      (!seller.isPlayerClub && !npcCanSell(s, seller, p)) ||
      recentlySignedLock(p, getCareerAbsoluteDay(s)))
  )
    return null;
  const month = dayIndexToUtcDate(utcYear, dayIndex).month;
  const years = p.contract.expiresJuneYear - utcYear - (month === 1 ? 0.5 : 0);
  if (kind === 'transfer' && years <= 0) return null;
  const value = calculateMarketValue({
    age: p.age,
    ovr,
    potential: p.potential,
    position: p.primaryPosition,
    contractYearsRemaining: years,
  });
  const wage = kind === 'loan' ? p.contract.wage : Math.max(p.contract.wage, estimateAnnualWage(ovr));
  const offer: TransferOffer = {
    id: [season, dayIndex, buyer.id, p.id, kind].join(':'),
    playerId: p.id,
    fromClubId: p.clubId,
    toClubId: buyer.id,
    kind,
    fee: kind === 'transfer' ? value * (p.age <= 21 && apps < 10 ? 0.825 : 1) : 0,
    wage,
    signingBonus: kind === 'loan' ? 0 : signingBonus(wage, kind === 'bosman' ? 'bosman' : 'transfer'),
    expiresJuneYear: kind === 'loan' ? p.contract.expiresJuneYear : utcYear + 3,
    createdDayIndex: dayIndex,
    expiresDayIndex: dayIndex,
    status: 'pending',
  };
  return offer.fee + offer.signingBonus + wage / 4 <= buyer.cash && canSubmitTransferOffer(s, offer)
    ? offer
    : null;
}

/** Actual roster management, not a match-strength bonus. External-market players
 * are fictional unregistered professionals; every signing pays normal wages and bonus.
 * Unselected market candidates remain available to every club/user. */
import { executeTransferOffer } from '../rules/transfersLoans';
import { removeSquadPlayer, SQUAD_MIN, SQUAD_MAX } from '../rules/squadGuards';
import { createFictionalPlayer } from '../rules/worldInit';
import { calculateMonthlyClubOpEx } from '../math/opex';
import { annualCommercialRevenue } from '../math/commercial';
import { resolveAcademyDecision } from '../rules/scoutingAcademy';
import { optimizeNpcTactics } from './npcLineupTactics';
import { POSITION_LINE } from '../config/ovrWeights';
import type { RngProvider } from '../interfaces';

const strength = (p: Player) => calculateOVR(p.skills, p.primaryPosition);
const roster = (s: WorldState, c: Club) => c.squadIds.map(id => s.players[id]!);
const average = (ps: Player[]) => ps.reduce((n,p) => n + strength(p),0) / Math.max(1,ps.length);
const removable = (s: WorldState, c: Club, p: Player) => !p.contract.loan &&
  !p.contract.hasPendingTransfer && !p.contract.isOnFarewellContract &&
  !recentlySignedLock(p,getCareerAbsoluteDay(s)) && strength(p)<95 &&
  c.squadIds.length>SQUAD_MIN;
function release(s: WorldState, c: Club, p: Player, severance: number): WorldState {
  const next=removeSquadPlayer(c,p.id);
  next.cash-=severance;
  next.currentMonthAccrued={...next.currentMonthAccrued,otherExpenses:next.currentMonthAccrued.otherExpenses+severance};
  return {...s,clubs:{...s.clubs,[c.id]:next},players:{...s.players,[p.id]:{...p,clubId:null,contract:{...p.contract,wage:0,hasPendingTransfer:false}}},
    freeAgentIds:[...s.freeAgentIds,p.id],freeAgents:{...s.freeAgents,[p.id]:{playerId:p.id,releasedDayIndex:s.calendar.dayIndex,releasedSeason:s.calendar.season}}};
}
function marketCandidate(s: WorldState,c:Club,reference:Player,target:number,serial:number,rng:RngProvider) {
  const id='external:'+s.calendar.season+':'+s.calendar.dayIndex+':'+c.id+':'+serial;
  const stream=rng.fork(id);
  const rating=Math.max(50,Math.min(91,Math.round(target)+stream.int(-1,2)));
  const p=createFictionalPlayer({id,clubId:c.id,nationality:reference.nationality,regionBucket:reference.portrait.regionBucket,position:reference.primaryPosition,
    age:stream.int(20,25),rating,startYear:s.calendar.utcYear,contractYears:3},stream);
  p.clubId=null;
  p.potential=Math.min(96,strength(p)+stream.int(3,10));
  p.contract.wage=0;
  return p;
}
function registerFree(s:WorldState,p:Player): WorldState {
  if(s.players[p.id])return s;
  return {...s,players:{...s.players,[p.id]:p},freeAgentIds:[...s.freeAgentIds,p.id],
    freeAgents:{...s.freeAgents,[p.id]:{playerId:p.id,releasedDayIndex:s.calendar.dayIndex,releasedSeason:s.calendar.season}},
    ovrDriftBaseline:{...s.ovrDriftBaseline,[p.id]:strength(p)}};
}
export function runNpcRecruitment(input: WorldState,rng:RngProvider):WorldState {
  let s=input;
  const {season,dayIndex,utcYear}=s.calendar;
  const ids=Object.values(s.clubs).filter(c=>!c.isPlayerClub).sort((a,b)=>a.id.localeCompare(b.id)).map(c=>c.id);
  for (const id of ids) {
    let c=s.clubs[id]!;
    if(c.npcStrengthTarget===undefined) {
      c={...c,npcStrengthTarget:average(roster(s,c))};
      s={...s,clubs:{...s.clubs,[id]:c}};
    }
    const target=c.npcStrengthTarget!;
    // Resolve mandatory NPC academy decisions. A weak graduate is released into the shared market.
    if(dayIndex===0)for(const pid of [...c.academyIds]) {
      const p=s.players[pid]!;
      if(p.age<21)continue;
      c=s.clubs[id]!;
      const weakest=roster(s,c).filter(q=>POSITION_LINE[q.primaryPosition]===POSITION_LINE[p.primaryPosition]).sort((a,b)=>strength(a)-strength(b))[0];
      const promote=c.cash>=0&&c.debtSeasons===0&&c.squadIds.length<22&&(!weakest||strength(p)>=strength(weakest)-2);
      s=resolveAcademyDecision(s,id,pid,promote?'promote':'release');
    }
    c=s.clubs[id]!;
    if(c.cash<0||c.debtSeasons>0) continue;
    const leagueSize=s.competitions.leagues[c.leagueId]!.clubIds.length;
    const revenue=annualCommercialRevenue(c,leagueSize);
    const annualRecurring=c.sponsorAnnual+revenue.broadcast+revenue.merchandise;
    // Keep an operating reserve and avoid spending income not yet earned.
    const maxMoves=dayIndex===0?7:3;
    for(let i=0;i<maxMoves;i++){
      c=s.clubs[id]!;
      const ps=roster(s,c), avg=average(ps);
      const old=ps.filter(p=>removable(s,c,p)).sort((a,b)=>
        (strength(a)-Math.max(0,a.age-29)*0.45)-(strength(b)-Math.max(0,b.age-29)*0.45)||a.id.localeCompare(b.id))[0];
      if(!old)break;
      if(avg>=target+0.25 && old.age<32 && strength(old)>=target-5)break;
      const desired=Math.max(target+1, strength(old)+2);
      // The external market is replenished from playable fictional footballers outside the simulated leagues.
      const candidate=marketCandidate(s,c,old,desired,i,rng);
      const existing=s.freeAgentIds.map(pid=>s.players[pid]!).filter(p=>p&&p.clubId===null&&p.age>=18&&p.age<=28&&
        p.primaryPosition===old.primaryPosition&&strength(p)>=desired-2&&strength(p)<=desired+3)
        .sort((a,b)=>strength(b)-strength(a)||a.id.localeCompare(b.id))[0];
      const p=existing??candidate, rating=strength(p);
      if(rating<=strength(old)+1)break;
      const wage=estimateAnnualWage(rating), bonus=signingBonus(wage,'transfer');
      const remaining=Math.max(0,old.contract.expiresJuneYear-utcYear-(dayIndex===184?0.5:0));
      const severance=remaining*old.contract.wage*0.5;
      const monthly=calculateMonthlyClubOpEx(c,s.players).total;
      const reserve=monthly*2;
      if(c.cash-bonus-severance<reserve || (monthly*12-old.contract.wage+wage>annualRecurring+Math.max(0,c.cash-reserve)+8 && wage>old.contract.wage))break;
      // Use the ordinary free-agent contract and transfer validator; release and acquisition are atomic.
      let proposed=existing?s:registerFree(s,candidate);
      // Removal at full capacity is safe because the replacement has the same natural position.
      const earlyRelease=c.squadIds.length>=SQUAD_MAX;
      if(earlyRelease)proposed=release(proposed,proposed.clubs[id]!,old,severance);
      const offer:TransferOffer={id:'npc-recruit:'+season+':'+dayIndex+':'+id+':'+p.id,playerId:p.id,fromClubId:null,toClubId:id,kind:'free_agent',fee:0,wage,signingBonus:bonus,expiresJuneYear:utcYear+3,createdDayIndex:dayIndex,expiresDayIndex:dayIndex,status:'pending'};
      const signed=executeTransferOffer(proposed,offer);
      if(!signed)break;
      const next=earlyRelease?signed:release(signed,signed.clubs[id]!,old,severance);
      // The incoming keeper is registered before any outgoing keeper is released.
      next.offers={...next.offers,[offer.id]:{...offer,status:'accepted'}};
      s=next;
    }
    c=s.clubs[id]!;
    // Renew affordable expired NPC contracts rather than leaving players indefinitely on outdated terms.
    if(dayIndex===0){
      const ps=roster(s,c);
      const players={...s.players};
      let changed=false;
      for(const p of ps)if(!p.contract.loan&&!p.contract.hasPendingTransfer&&!p.contract.isOnFarewellContract&&p.contract.expiresJuneYear<=utcYear){
        const wage=Math.min(p.contract.wage,estimateAnnualWage(strength(p)));
        players[p.id]={...p,contract:{...p.contract,wage,expiresJuneYear:utcYear+(p.age>=32?1:3)}};
        changed=true;
      }
      if(changed)s={...s,players};
    }
  }
  // A small additional external market intake is open to user and NPC clubs alike.
  if(dayIndex===0)for(const league of Object.values(s.competitions.leagues)){
    const c=s.clubs[league.clubIds[Math.floor(league.clubIds.length/2)]!]!;
    const reference=roster(s,c).filter(p=>p.primaryPosition!=='GK');
    for(let i=0;i<2;i++){
      const p=reference[(season+i*7)%reference.length];
      if(p)s=registerFree(s,marketCandidate(s,c,p,average(roster(s,c))+1,100+i,rng));
    }
  }
  for(const id of ids){
    const c=s.clubs[id]!, f=s.competitions.leagues[c.leagueId]?.fixtures.find(f=>f.dayIndex>=dayIndex&&(f.homeClubId===id||f.awayClubId===id));
    if(f)s.clubs[id]=optimizeNpcTactics(c,s.players,f);
  }
  return s;
}
