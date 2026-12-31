import { audioAdapter } from '@/audio/audioAdapter';
import { useEffect, useRef, useState } from 'react';
import { SCOUTING_LEVELS } from '@/engine/config/staff';
import { SCOUT_MISSION_COST, cancelLockedMission, scoutedPotentialBand, startScoutMission } from '@/engine/rules/scoutingAcademy';
import { marketOffer, submitMarketOffer } from '@/engine/rules/marketOffers';
import { canSubmitTransferOffer, getCareerAbsoluteDay } from '@/engine/rules/transfersLoans';
import { calculateOVR } from '@/engine/math/ovr';
import { REGION_BUCKETS } from '@/engine/types';
import { getLocale } from '@/i18n';
import { Badge, Button, Card, EmptyState, StatBar, PlayerPortrait, resolvePlayerPortraits } from '../components';
import { gameStore, useGameStore, type GameStore } from '../hooks/useGameStore';
import { PlayerProfileModal } from './PlayerProfileModal';

export function ScoutingScreen({store=gameStore,onReveal}:{store?:GameStore;onReveal?:(playerId:string)=>void}){
  const{world,busy,navigationBlocked,actions}=useGameStore(store),fa=getLocale()==='fa';
  const[country,setCountry]=useState(''),[notice,setNotice]=useState(''),[profile,setProfile]=useState<string|null>(null),[revealed,setRevealed]=useState<string[]>([]),[reportLimit,setReportLimit]=useState(40);
  const seen=useRef<Set<string>|null>(null);
  useEffect(()=>{
    if(!world)return;
    const ids=Object.values(world.scoutCountries).flatMap(c=>c.scoutedPlayerIds), fresh=seen.current?ids.filter(id=>!seen.current?.has(id)):[];
    seen.current=new Set(ids); if(!fresh.length)return;
    setRevealed(fresh); audioAdapter.playSfx('scouting_reveal'); for(const id of fresh)onReveal?.(id);
    const timer=setTimeout(()=>setRevealed([]),1500);return()=>clearTimeout(timer);
  },[world,onReveal]);
  if(!world)return <EmptyState title={fa?'بازی فعال نیست':'No active career'}/>;
  const club=world.clubs[world.playerClubId]!,config=SCOUTING_LEVELS[club.staffLevels.scouting],day=getCareerAbsoluteDay(world),locked=busy||navigationBlocked,debt=club.cash<0||club.debtSeasons>0;
  const countries=Object.values(world.scoutCountries),selected=country||countries[0]?.countryId||'';
  const pool=new Set(world.scoutPoolIds);
  const reports=countries.flatMap(c=>c.scoutedPlayerIds).filter(id=>pool.has(id)&&world.players[id]?.portrait.isPortraitRevealed);
  const visibleReports=reports.slice(-reportLimit).reverse();
  const portraits=resolvePlayerPortraits(world,visibleReports.map(id=>world.players[id]!));
  const missionRows=Array.from({length:Math.max(config.concurrentSlots,...club.activeScoutMissions.map(m=>m.slotIndex+1))},(_,i)=>({index:i,mission:club.activeScoutMissions.find(m=>m.slotIndex===i)}));
  return <section className="space-y-3"><h1 className="text-xl font-semibold text-gold">{fa?'استعدادیابی':'Scouting'}</h1>
    <Card className="space-y-2"><StatBar label={fa?'بودجه اختصاصی':'Restricted budget'} value={club.restrictedScoutingBudget} max={1.2} displayValue={'€'+club.restrictedScoutingBudget.toFixed(2)+'M'}/><p className="text-xs text-muted">{fa?'انقضا ۳۰ ژوئن فصل اول؛ جدا از موجودی باشگاه':'Expires 30 June S1; separate from club cash'}</p></Card>
    {debt&&<Card className="text-critical border-critical">{fa?'قفل بدهی؛ مأموریت جدید ممنوع':'Debt lock: no new missions'}</Card>}
    <div className="grid items-start gap-3 min-[700px]:grid-cols-2"><Card className="space-y-2"><h2 className="font-medium">{fa?'ظرفیت مأموریت':'Mission slots'} · {config.concurrentSlots}</h2>
      {missionRows.map(({index,mission})=><div key={index} className="border-b border-border p-2 text-sm"><div className="flex items-center justify-between gap-2"><span>{index+1} · {mission?.countryCode??(fa?'خالی':'Available')}</span>{mission?.lockedSlot&&<Badge tone="tactical">Locked slot</Badge>}</div>{mission&&<><StatBar label={fa?'زمان باقی‌مانده':'Remaining'} value={Math.max(0,mission.completionDayIndex-day)} max={mission.completionDayIndex-mission.startedDayIndex} displayValue={Math.max(0,mission.completionDayIndex-day)+'d'}/>{mission.lockedSlot&&<Button variant="secondary" className="mt-2 w-full" disabled={locked} onClick={()=>void actions.update('cancel-scout',w=>{const c=w.clubs[w.playerClubId]!,r=cancelLockedMission(c,mission.id,getCareerAbsoluteDay(w),w.calendar.season>1);w.clubs[c.id]=r.club;setNotice('Refund €'+r.refund.toFixed(3)+'M');return w;}).catch(()=>{})}>{fa?'لغو (۵۰٪ روزهای باقی‌مانده)':'Cancel (50% remaining days)'}</Button>}</>}</div>)}
      <label className="block space-y-1"><span className="text-sm text-muted">{fa?'کشور':'Country'} ({countries.length})</span><select className="min-h-11 w-full rounded border border-border bg-background px-2" value={selected} onChange={e=>setCountry(e.target.value)}>{REGION_BUCKETS.map(region=><optgroup key={region} label={region}>{countries.filter(c=>c.regionBucket===region).map(c=><option key={c.countryId} value={c.countryId}>{c.countryId}</option>)}</optgroup>)}</select></label>
      <Button className="w-full" disabled={locked||debt||!selected||!missionRows.some(r=>r.index<config.concurrentSlots&&!r.mission)} onClick={()=>void actions.update('scout-start',w=>{const r=startScoutMission(w.clubs[w.playerClubId]!,selected,w);setNotice(r.ok?(fa?'مأموریت آغاز شد':'Mission started'):r.reason);return r.state;}).catch(()=>{})}>{fa?'آغاز مأموریت':'Start mission'} · €{SCOUT_MISSION_COST.toFixed(2)}M</Button>
      {notice&&<p role="status" className="text-sm text-tactical">{notice}</p>}
      <p className="text-xs text-muted">New prospects are discovered on demand. No fixed country quota.</p>
    </Card>
    <div className="space-y-3"><h2 className="font-medium text-gold">{fa?'گزارش‌ها':'Reports'} · ±{config.potentialError}</h2>
    {!reports.length&&<EmptyState title={fa?'گزارشی موجود نیست':'No reports yet'}/>}
    {visibleReports.map(id=>{const p=world.players[id]!,band=scoutedPotentialBand(world,p),offer=marketOffer(world,p,'scout_pool'),pending=Object.values(world.offers).some(o=>o.playerId===id&&o.status==='pending'&&o.toClubId===club.id);return <Card key={id} className={revealed.includes(id)?'motion-safe:animate-pulse border-info':''}><button className="flex min-h-11 w-full justify-between items-center gap-2 text-start" onClick={()=>{audioAdapter.playSfx('ui_tap');setProfile(id);}}><PlayerPortrait player={p} world={world} resolved={portraits.get(id)} className="w-12"/><span className="flex-1">{p.name}<span className="block text-xs text-muted">{p.nationality} · {p.age} · {p.primaryPosition}</span></span><span className="text-end"><strong>{calculateOVR(p.skills,p.primaryPosition)}</strong><span className="block text-xs text-muted">{fa?'پتانسیل تخمینی':'Estimated potential'} {band.join('–')}</span></span></button><Button variant="secondary" className="mt-2 w-full" disabled={locked||pending||!canSubmitTransferOffer(world,offer)||offer.signingBonus>Math.max(0,club.cash)} onClick={()=>void actions.update('scout-sign:'+id,w=>submitMarketOffer(w,marketOffer(w,w.players[id]!,'scout_pool'))).then(()=>setNotice('Signing offer queued for end of day')).catch(e=>setNotice(String(e)))}>{pending?'Offer pending':'Queue 3-year offer · €'+offer.wage.toFixed(3)+'M/yr + €'+offer.signingBonus.toFixed(3)+'M bonus'}</Button></Card>;})}
    {reportLimit<reports.length&&<Button variant="secondary" className="w-full" onClick={()=>setReportLimit(n=>n+40)}>Load more reports ({reports.length})</Button>}
    </div></div><PlayerProfileModal store={store} playerId={profile} onClose={()=>setProfile(null)}/>
  </section>;
}
