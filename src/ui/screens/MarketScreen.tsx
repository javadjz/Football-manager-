import { useState } from 'react';
import { canLoanPlayer, canMakeBosmanOffer, canSubmitTransferOffer } from '@/engine/rules/transfersLoans';
import { decideMarketOffer, marketOffer, releasedAgeDays, submitMarketOffer } from '@/engine/rules/marketOffers';
import { calculateOVR } from '@/engine/math/ovr';
import { POSITIONS, type Player, type TransferOffer, type WorldState } from '@/engine/types';
import { getLocale } from '@/i18n';
import { Badge, Button, Card, EmptyState, Modal, Tabs } from '../components';
import { gameStore, useGameStore, type GameStore } from '../hooks/useGameStore';
import { PlayerProfileModal } from './PlayerProfileModal';

type Tab='search'|'free'|'bosman'|'offers';
const input='min-h-11 w-full rounded border border-border bg-background px-2 text-sm';
const money=(n:number)=>'€'+n.toFixed(3)+'M';
function OfferModal({world,player,kind,onClose,onSubmit,busy}:{world:WorldState;player:Player;kind:TransferOffer['kind'];onClose:()=>void;onSubmit:(o:TransferOffer)=>void;busy:boolean}){
  const fa=getLocale()==='fa',base=marketOffer(world,player,kind);
  const [fee,setFee]=useState(base.fee),[wage,setWage]=useState(base.wage),[years,setYears]=useState(3);
  const o=marketOffer(world,player,kind,{fee,wage,years});
  const eligible=canSubmitTransferOffer(world,o)&&o.fee+o.signingBonus<=Math.max(0,world.clubs[world.playerClubId]!.cash);
  return <Modal open onClose={onClose} dismissible={!busy} title={player.name+' · '+kind} footer={<Button className="w-full" disabled={!eligible} busy={busy} onClick={()=>onSubmit(o)}>{fa?'ثبت پیشنهاد':'Queue offer'}</Button>}>
    <div className="space-y-3">
      {kind==='loan'?<Card className="space-y-2 text-sm"><p>{fa?'پس از بازگشت بیش از ۶ ماه قرارداد':'More than 6 months after return'}: {canLoanPlayer(player,world.calendar.utcYear,world.calendar.dayIndex)?'✓':'✗'}</p><p>{fa?'پرداخت ۱۰۰٪ دستمزد و بیمه؛ بازی مقابل باشگاه مالک ممنوع':'100% wage & insurance; cannot play parent club.'}</p><p>{money(o.wage)}/yr</p></Card>:<>
      {kind==='transfer'&&<label className="block space-y-1"><span>{fa?'مبلغ انتقال (€M)':'Fee (€M)'}</span><input className={input} type="number" min={0} step={0.05} value={fee} onChange={e=>setFee(Math.max(0,Number(e.target.value)))}/></label>}
      <label className="block space-y-1"><span>{fa?'دستمزد سالانه (€M)':'Annual wage (€M)'}</span><input className={input} type="number" min={0} step={0.01} value={wage} onChange={e=>setWage(Math.max(0,Number(e.target.value)))}/></label>
      <label className="block space-y-1"><span>{fa?'مدت قرارداد':'Contract years'}</span><select className={input} value={years} onChange={e=>setYears(Number(e.target.value))}>{[1,2,3,4,5].map(n=><option key={n}>{n}</option>)}</select></label></>}
      <p className="text-sm">{fa?'پاداش امضا':'Signing bonus'}: {money(o.signingBonus)} · {kind==='loan'?'0%':kind==='bosman'?'15%':'12%'}</p>
      <p className="text-xs text-muted">{fa?'تمدید ۱۰٪ · انتقال ۱۲٪ · بوسمن ۱۵٪':'Renewal 10% · transfer 12% · Bosman 15%'}</p>
      {!eligible&&<p className="text-critical text-sm">{fa?'پیشنهاد به دلیل بودجه، بدهی، پنجره یا تعداد بازیکنان مجاز نیست.':'Blocked by budget, debt, window or squad checks.'}</p>}
    </div>
  </Modal>;
}
export function MarketScreen({store=gameStore}:{store?:GameStore}){
  const{world,busy,navigationBlocked,actions}=useGameStore(store),fa=getLocale()==='fa';
  const[tab,setTab]=useState<Tab>('search'),[query,setQuery]=useState(''),[clubFilter,setClubFilter]=useState(''),[position,setPosition]=useState(''),[limit,setLimit]=useState(40);
  const[profile,setProfile]=useState<string|null>(null),[offer,setOffer]=useState<{id:string;kind:TransferOffer['kind']}|null>(null),[counter,setCounter]=useState<{id:string;fee:number}|null>(null);
  if(!world)return <EmptyState title={fa?'بازی فعال نیست':'No active career'}/>;
  const club=world.clubs[world.playerClubId]!,locked=busy||navigationBlocked,npcs=Object.values(world.clubs).filter(c=>!c.isPlayerClub);
  const run=(key:string,fn:(w:WorldState)=>WorldState)=>void actions.update(key,fn).catch(()=>{});
  const filter=(p:Player)=>p.name.toLowerCase().includes(query.toLowerCase())&&(!position||p.primaryPosition===position);
  const search=npcs.filter(c=>!clubFilter||c.id===clubFilter).flatMap(c=>c.squadIds.map(id=>world.players[id]!)).filter(filter);
  const lists=(players:Player[],kind:TransferOffer['kind'])=><div className="space-y-2">
    {players.slice(0,limit).map(p=><Card key={p.id} className="space-y-2 p-3">
      <button className="flex min-h-11 w-full items-center justify-between text-start gap-2" onClick={()=>setProfile(p.id)}><span><Badge>{p.primaryPosition}</Badge> {p.name}<span className="block text-xs text-muted">{p.age} · {p.clubId?world.clubs[p.clubId]?.shortName:'FA'}</span></span><strong>{calculateOVR(p.skills,p.primaryPosition)}</strong></button>
      {kind==='free_agent'&&<Badge tone={releasedAgeDays(world,p.id)>=180?'tactical':'neutral'}>{releasedAgeDays(world,p.id)}d / 180</Badge>}
      <div className="flex gap-2"><Button className="flex-1" variant="secondary" disabled={locked} onClick={()=>setOffer({id:p.id,kind})}>{fa?'پیشنهاد':'Offer'}</Button>{kind==='transfer'&&<Button className="flex-1" variant="secondary" disabled={locked} onClick={()=>setOffer({id:p.id,kind:'loan'})}>{fa?'قرضی':'Loan'}</Button>}</div>
    </Card>)}
    {!players.length&&<EmptyState title={fa?'بازیکنی یافت نشد':'No players'}/>}
    {limit<players.length&&<Button variant="secondary" className="w-full" onClick={()=>setLimit(n=>n+40)}>{fa?'نمایش بیشتر':'Load more'} ({players.length})</Button>}
  </div>;
  const offers=Object.values(world.offers).filter(o=>o.fromClubId===club.id||o.toClubId===club.id).sort((a,b)=>b.createdDayIndex-a.createdDayIndex);
  const inbox=<div className="space-y-2">{offers.map(o=><Card key={o.id} className="space-y-2"><div className="flex justify-between gap-2"><span>{world.players[o.playerId]?.name??o.playerId}</span><Badge>{o.status}</Badge></div><p className="text-sm text-muted">{o.kind} · {money(o.fee)} · {money(o.wage)}/yr · {world.clubs[o.toClubId]?.shortName} · {fa?'رقبا':'Competing'} {Object.values(world.offers).filter(b=>b.playerId===o.playerId&&b.status==='pending'&&b.id!==o.id).length}</p>
    {o.status==='pending'&&<div className="flex flex-wrap gap-2">{o.fromClubId===club.id&&<Button disabled={locked} onClick={()=>run('offer:'+o.id,w=>decideMarketOffer(w,o.id,'accept'))}>{fa?'تأیید':'Accept'}</Button>}{o.kind==='transfer'&&<Button variant="secondary" disabled={locked} onClick={()=>setCounter({id:o.id,fee:o.fee})}>{fa?'پیشنهاد متقابل':'Counter'}</Button>}<Button variant="danger" disabled={locked} onClick={()=>run('offer:'+o.id,w=>decideMarketOffer(w,o.id,'reject'))}>{fa?'رد':'Reject'}</Button></div>}
  </Card>)}{!offers.length&&<EmptyState title={fa?'پیشنهادی وجود ندارد':'No offers'}/>}<p className="text-xs text-muted">{fa?'پیشنهادهای تأییدشده در پایان روز حل می‌شوند.':'Approved bids resolve at end of day.'}</p></div>;
  return <section className="space-y-3"><h1 className="text-xl font-semibold">{fa?'بازار نقل‌وانتقالات':'Transfer market'}</h1>
    {(club.cash<0||club.debtSeasons>0)&&<Card className="border-critical text-critical text-sm">{fa?'قفل بدهی؛ خرید مسدود است مگر بحران دروازه‌بان.':'Debt lock: purchases blocked except GK crisis.'}</Card>}
    {tab!=='offers'&&<div className="grid grid-cols-2 gap-2"><input className={input} placeholder={fa?'جستجوی نام':'Search name'} value={query} onChange={e=>{setQuery(e.target.value);setLimit(40);}}/><select className={input} value={position} onChange={e=>{setPosition(e.target.value);setLimit(40);}}><option value="">{fa?'همه پست‌ها':'All positions'}</option>{POSITIONS.map(p=><option key={p}>{p}</option>)}</select></div>}
    <Tabs<Tab> label="Market" value={tab} onChange={t=>{setTab(t);setLimit(40);}} items={[
      {id:'search',label:fa?'جستجو':'Search',panel:<div className="space-y-2"><select className={input} value={clubFilter} onChange={e=>{setClubFilter(e.target.value);setLimit(40);}}><option value="">{fa?'همه باشگاه‌ها':'All clubs'} ({npcs.length})</option>{npcs.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select>{lists(search,'transfer')}</div>},
      {id:'free',label:fa?'آزاد':'Free agents',panel:lists(world.freeAgentIds.map(id=>world.players[id]!).filter(filter),'free_agent')},
      {id:'bosman',label:'Bosman',panel:lists(search.filter(p=>canMakeBosmanOffer(p,world.calendar.utcYear,world.calendar.dayIndex)),'bosman')},
      {id:'offers',label:fa?'پیشنهادها':'Offers',panel:inbox}
    ]}/>
    <PlayerProfileModal playerId={profile} onClose={()=>setProfile(null)} store={store}/>
    {offer&&world.players[offer.id]&&<OfferModal key={offer.id+offer.kind} world={world} player={world.players[offer.id]!} kind={offer.kind} busy={locked} onClose={()=>setOffer(null)} onSubmit={o=>{void actions.update('market-offer',w=>submitMarketOffer(w,o)).then(()=>{setOffer(null);setTab('offers');}).catch(()=>{});}}/>}
    <Modal open={!!counter} onClose={()=>setCounter(null)} title={fa?'پیشنهاد متقابل':'Counter offer'} footer={<Button className="w-full" disabled={locked} onClick={()=>{if(counter){run('counter:'+counter.id,w=>decideMarketOffer(w,counter.id,'counter',counter.fee));setCounter(null);}}}>{fa?'ثبت':'Submit'}</Button>}>{counter&&<input className={input} aria-label="Fee EUR M" type="number" min={0} step={0.05} value={counter.fee} onChange={e=>setCounter({...counter,fee:Math.max(0,Number(e.target.value))})}/>}</Modal>
  </section>;
}
