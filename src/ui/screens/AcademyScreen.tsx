import { useState } from 'react';
import { getAgeBand, getAnnualSkillDeltaRange } from '@/engine/config/ageCurve';
import { calculateOVR } from '@/engine/math/ovr';
import { getAcademyPromotionQueue, resolveAcademyDecision, scoutedPotentialBand } from '@/engine/rules/scoutingAcademy';
import { countSquadGoalkeepers, markRecentlySigned, spawnCrisisGoalkeeper, validateSquad } from '@/engine/rules/squadGuards';
import { applyProfileAction, profileDepartureBlock, profileReleaseFee } from '@/engine/rules/playerProfileActions';
import { marketOffer } from '@/engine/rules/marketOffers';
import { canSubmitTransferOffer, getCareerAbsoluteDay } from '@/engine/rules/transfersLoans';
import { createRng, hashString } from '@/engine/rng';
import type { Player, WorldState } from '@/engine/types';
import { getLocale } from '@/i18n';
import { Badge, Button, Card, EmptyState, Modal } from '../components';
import { gameStore, useGameStore, type GameStore } from '../hooks/useGameStore';
import { PlayerProfileModal } from './PlayerProfileModal';

function syncQueue(world:WorldState) {
  world.mandatorySquadQueue=Object.values(world.clubs).filter(c=>!validateSquad(c,world.players).valid).map(c=>c.id);
  return world;
}
export function AcademyScreen({store=gameStore,initialQueue=false,onBack}:{store?:GameStore;initialQueue?:boolean;onBack?:()=>void}){
  const{world,busy,navigationBlocked,actions}=useGameStore(store),fa=getLocale()==='fa';
  const[queue,setQueue]=useState(initialQueue),[profile,setProfile]=useState<string|null>(null),[confirm,setConfirm]=useState<{id:string;action:'promote'|'release'|'trim'}|null>(null),[notice,setNotice]=useState('');
  if(!world)return <EmptyState title={fa?'بازی فعال نیست':'No active career'}/>;
  const club=world.clubs[world.playerClubId]!,locked=busy||navigationBlocked,gks=countSquadGoalkeepers(club,world.players);
  const mandatory=getAcademyPromotionQueue(club,world.players),size=club.squadIds.length,academy=club.academyIds.map(id=>world.players[id]!);
  const run=(key:string,fn:(w:WorldState)=>WorldState)=>void actions.update(key,w=>syncQueue(fn(w))).then(()=>{setConfirm(null);}).catch(e=>setNotice(String(e)));
  const canPromote=(p:Player)=>size<28&&((club.cash>=0&&club.debtSeasons===0)||(p.primaryPosition==='GK'&&gks<3));
  const playerRow=(p:Player)=>{const ovr=calculateOVR(p.skills,p.primaryPosition),band=scoutedPotentialBand(world,p),range=getAnnualSkillDeltaRange(p.age,'physical',ovr,p.primaryPosition==='GK');return <Card key={p.id} className="space-y-2 p-3">
    <button className="min-h-11 flex w-full items-center justify-between gap-2 text-start" onClick={()=>setProfile(p.id)}><span>{p.name}<span className="block text-xs text-muted">{p.age} · {p.primaryPosition}</span></span><strong>{ovr}</strong></button>
    <p className="text-xs text-muted">{fa?'بازه استعداد تخمینی':'Scouted potential'} {band.join('–')} · {fa?'روند سنی (بدنی)':'Age curve (physical)'} {getAgeBand(p.age)}: {range[0]}…{range[1]}</p>
    <div className="flex gap-2"><Button className="flex-1" variant="secondary" disabled={locked||!canPromote(p)} onClick={()=>setConfirm({id:p.id,action:'promote'})}>{fa?'ارتقا':'Promote'}</Button><Button className="flex-1" variant="danger" disabled={locked} onClick={()=>setConfirm({id:p.id,action:'release'})}>{fa?'آزادسازی':'Release'}</Button></div>
  </Card>;};
  const freeGk=world.freeAgentIds.map(id=>world.players[id]!).filter(p=>p.primaryPosition==='GK');
  const crisis=()=>run('crisis-gk',w=>{
    const seed=createRng(hashString(w.careerSeed,w.calendar.season,w.calendar.dayIndex,'emergency-gk'));
    const spawned=spawnCrisisGoalkeeper(w,w.playerClubId,seed);
    if(!spawned.spawnedId)throw Error('Emergency keeper unavailable: check academy, free agents or squad cap');
    setNotice(fa?'دروازه‌بان اضطراری جذب شد':'Emergency goalkeeper signed');return spawned.state;
  });
  const signGk=(id:string)=>run('crisis-sign',w=>{
    const o=marketOffer(w,w.players[id]!,'free_agent');if(!canSubmitTransferOffer(w,o)||o.signingBonus>Math.max(0,w.clubs[w.playerClubId]!.cash))throw Error('Free agent not affordable');
    const c=w.clubs[w.playerClubId]!,p=w.players[id]!;
    if(countSquadGoalkeepers(c,w.players)>=3||p.primaryPosition!=='GK')throw Error('No goalkeeper crisis');
    c.cash-=o.signingBonus;c.currentMonthAccrued.signingBonuses+=o.signingBonus;c.squadIds.push(id);
    w.players[id]=markRecentlySigned({...p,clubId:c.id,contract:{...p.contract,wage:o.wage,signingBonus:o.signingBonus,expiresJuneYear:o.expiresJuneYear,hasPendingTransfer:false,isOnFarewellContract:false}},getCareerAbsoluteDay(w));
    delete w.players[id]!.contract.farewellEndSeason;w.freeAgentIds=w.freeAgentIds.filter(x=>x!==id);delete w.freeAgents[id];return w;
  });
  const needs=mandatory.length>0||size>28||size<18||gks<3;
  return <section className="space-y-3"><header className="flex justify-between gap-2"><h1 className="text-xl font-semibold">{fa?'آکادمی':'Academy'}</h1>{onBack&&<Button variant="ghost" onClick={onBack}>{fa?'بازگشت':'Back'}</Button>}</header>
    <Card className="flex justify-between gap-2"><Badge>{academy.length} {fa?'جوان':'Youth'}</Badge><Badge>{size}/28</Badge><Badge tone={gks<3?'critical':'neutral'}>GK {gks}/3</Badge></Card>
    {needs&&<Button className="w-full" variant="secondary" onClick={()=>setQueue(true)}>{fa?'رفع موارد اجباری':'Resolve mandatory queue'}</Button>}
    {!academy.length&&<EmptyState title={fa?'آکادمی خالی است':'Academy is empty'}/>}
    {academy.map(playerRow)}
    <Modal open={queue} onClose={()=>setQueue(false)} title={fa?'صف اجباری ترکیب':'Mandatory squad queue'}>
      <div className="space-y-3">
        {!!mandatory.length&&<><h3>{fa?'بازیکنان ۲۱ سال':'Academy age 21+'}</h3>{mandatory.map(id=>playerRow(world.players[id]!))}</>}
        {size>28&&<><h3>{fa?'کاهش ترکیب به ۲۸':'Trim to 28'} ({size})</h3>{club.squadIds.map(id=>world.players[id]!).filter(p=>!profileDepartureBlock(world,club,p)).map(p=><div key={p.id} className="flex items-center justify-between gap-2 border-b border-border py-2"><span className="text-sm">{p.name} · {p.primaryPosition}</span><Button variant="danger" disabled={locked||club.cash<profileReleaseFee(world,p)} onClick={()=>setConfirm({id:p.id,action:'trim'})}>{fa?'آزادسازی':'Release'}</Button></div>)}</>}
        {gks<3&&<Card className="space-y-2 border-critical"><h3>{fa?'بحران دروازه‌بان':'GK crisis'} · {gks}/3</h3>
          {academy.filter(p=>p.primaryPosition==='GK').map(playerRow)}
          {freeGk.map(p=><div key={p.id} className="flex justify-between gap-2"><span>{p.name}</span><Button disabled={locked||size>=28} variant="secondary" onClick={()=>signGk(p.id)}>{fa?'جذب آزاد':'Sign free agent'}</Button></div>)}
          <Button className="w-full" disabled={locked||size>=28||academy.some(p=>p.primaryPosition==='GK')||(world.freeAgentIds.length>0&&club.cash>=0&&club.debtSeasons===0)} onClick={crisis}>{fa?'دروازه‌بان اضطراری رایگان':'Free emergency GK'}</Button>
        </Card>}
        {size<18&&<p className="text-critical text-sm">{fa?'حداقل ۱۸ بازیکن لازم است؛ بازیکن آکادمی را ارتقا دهید یا از بازار جذب کنید.':'At least 18 players required; promote academy players or sign via market.'}</p>}
        {!needs&&<p className="text-info">{fa?'همه موارد حل شدند.':'All squad checks resolved.'}</p>}
        {notice&&<p role="status" className="text-sm text-tactical">{notice}</p>}
      </div>
    </Modal>
    <Modal open={!!confirm} onClose={()=>setConfirm(null)} title={fa?'تأیید تصمیم':'Confirm decision'} footer={<Button className="w-full" disabled={locked} onClick={()=>{if(confirm)run('academy:'+confirm.id,w=>confirm.action==='trim'?applyProfileAction(w,confirm.id,{kind:'release'}):resolveAcademyDecision(w,w.playerClubId,confirm.id,confirm.action));}}>{fa?'تأیید':'Confirm'}</Button>}>{confirm&&<p>{world.players[confirm.id]?.name} · {confirm.action}{confirm.action==='trim'?' · €'+profileReleaseFee(world,world.players[confirm.id]!).toFixed(3)+'M':''}</p>}</Modal>
    <PlayerProfileModal playerId={profile} store={store} onClose={()=>setProfile(null)}/>
  </section>;
}
