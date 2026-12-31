import { audioAdapter } from '@/audio/audioAdapter';
import { useState } from 'react';
import { CLUB_OPEX_CONFIG, STAFF_ANNUAL_WAGES, STAFF_UPGRADE_COST } from '@/engine/config/opex';
import { SCOUTING_LEVELS } from '@/engine/config/staff';
import { calculateMonthlyClubOpEx, calculateCampCost, calculateTravelCost, getClubStars } from '@/engine/math/opex';
import { annualCommercialRevenue } from '@/engine/math/commercial';
import { applyDebtModeGuards, cancelStadiumUpgrade, orderStadiumUpgrade } from '@/engine/rules/stadiumFinance';
import { downgradeStaffLevel } from '@/engine/rules/scoutingAcademy';
import { CAMP_TIERS, TRAVEL_TIERS, type Club, type StaffDepartment, type StaffLevel, type StadiumLevel, type StadiumVisualSelection, type WorldState, type CampTier, type TravelTier } from '@/engine/types';
import { stadiumVisualRecipe } from '@/engine/rules/visualCatalog';
import { StadiumDesignPicker } from '../components/StadiumDesignPicker';
import { StadiumHero, StadiumPitchPreview } from '../components/SceneArtwork';
import { getLocale } from '@/i18n';
import { Badge, Button, Card, EmptyState, Modal } from '../components';
import { gameStore, useGameStore, type GameStore } from '../hooks/useGameStore';
const departments=['analyst','fitness','medical','academy','scouting'] as const;
const money=(n:number)=>'€'+n.toFixed(3)+'M';
type Action={kind:'order';visual:StadiumVisualSelection}|{kind:'cancel'}|{kind:'staff';dept:StaffDepartment;level:StaffLevel};
export function FinanceStaffScreen({store=gameStore}:{store?:GameStore}){
  const{world,busy,navigationBlocked,actions}=useGameStore(store),fa=getLocale()==='fa',[confirm,setConfirm]=useState<Action|null>(null);
  if(!world)return <EmptyState title={fa?'بازی فعال نیست':'No active career'}/>;
  const c=world.clubs[world.playerClubId]!,guards=applyDebtModeGuards(c),debt=guards.debtMode,locked=busy||navigationBlocked,m=calculateMonthlyClubOpEx(c,world.players);
  const commercial=annualCommercialRevenue(c,world.competitions.leagues[c.leagueId]!.clubIds.length);
  const rows:[string,number][]=[['Player wages',m.playerWages],...departments.map(d=>[d,m.staffWages[d]] as [string,number]),['Stadium',m.stadiumMaintenance],['Academy',m.academyBase+m.academyPlayers],['Admin / utilities',m.adminUtilities],['Insurance',m.insurance],['Payroll tax',m.payrollTax]];
  const update=(fn:(club:Club,w:WorldState)=>Club,sound?:'coin'|'upgrade')=>void actions.update('club-finance',w=>{const club=w.clubs[w.playerClubId]!;w.clubs[club.id]=fn(club,w);return w;}).then(()=>{if(sound)audioAdapter.playSfx(sound);}).catch(()=>{});
  const target=c.stadiumLevel<11?(c.stadiumLevel+1) as StadiumLevel:null;
  const run=()=>{if(!confirm)return;const op=confirm;update((club,w)=>{
    if(op.kind==='order'||op.kind==='cancel'){
      const r=op.kind==='order'?orderStadiumUpgrade(club,w.calendar.dayIndex,op.visual):cancelStadiumUpgrade(club,w.calendar.dayIndex);
      if(!r.ok)throw Error(r.reason);
      return {...r.club,currentMonthAccrued:{...r.club.currentMonthAccrued,...(op.kind==='order'?{stadiumExpenses:r.club.currentMonthAccrued.stadiumExpenses+r.amount}:{income:r.club.currentMonthAccrued.income+r.amount})}};
    }
    const {dept,level}=op as Extract<Action,{kind:'staff'}>,old=club.staffLevels[dept];
    if(level<old)return downgradeStaffLevel(club,dept,level);
    if(level!==old+1||applyDebtModeGuards(club).debtMode||club.cash<STAFF_UPGRADE_COST[level])throw Error('Upgrade blocked');
    const cost=STAFF_UPGRADE_COST[level],next={...club,cash:club.cash-cost,staffLevels:{...club.staffLevels,[dept]:level},currentMonthAccrued:{...club.currentMonthAccrued,staffExpenses:club.currentMonthAccrued.staffExpenses+cost}};
    if(dept==='scouting')next.activeScoutMissions=next.activeScoutMissions.map(m=>({...m,lockedSlot:m.slotIndex>=SCOUTING_LEVELS[level].concurrentSlots}));
    return next;
  },op.kind==='cancel'?'coin':op.kind==='staff'&&op.level<c.staffLevels[op.dept]?undefined:'upgrade');setConfirm(null);};
  return <section className="space-y-3"><h1 className="text-xl font-semibold text-gold">{fa?'مالی و کارکنان':'Finance & staff'}</h1>
    <Card className="flex justify-between"><span>{fa?'موجودی':'Cash'}</span><strong className={debt?'text-critical':''}>{money(c.cash)}</strong></Card>
    <Card className="space-y-2"><h2>Supporters & commercial revenue</h2><div className="flex justify-between"><span>Social media followers</span><strong>{commercial.fans.toLocaleString('en-US')}</strong></div><div className="flex justify-between text-sm"><span>Previous league position</span><span>{c.previousLeagueRank ?? '—'}</span></div><div className="flex justify-between text-sm"><span>Broadcast rights / year</span><strong>{money(commercial.broadcast)}</strong></div><div className="flex justify-between text-sm"><span>Shirt sales / year</span><strong>{commercial.shirts.toLocaleString('en-US')} · {money(commercial.merchandise)}</strong></div></Card>
    {debt&&<Card className="border-critical text-critical text-sm">{fa?'قفل بدهی؛ سفر و اردو اقتصادی، ارتقا ممنوع.':'Debt lock: economy travel and camp, no upgrades.'}</Card>}
    <div className="grid items-start gap-3 min-[700px]:grid-cols-2"><div className="space-y-3"><Card className="space-y-2"><h2>{fa?'هزینه ثابت ماهانه':'Monthly fixed OpEx'}</h2>{rows.map(([name,value])=><div key={name} className="flex justify-between gap-2 text-sm"><span className="text-muted">{name}</span><span>{money(value)}</span></div>)}<div className="flex justify-between border-t border-border pt-2"><strong>Total</strong><strong>{money(m.total)}</strong></div></Card>
    <Card className="space-y-2"><h2>{fa?'دفتر ماهانه':'Monthly ledger'}</h2>{[...c.monthlyLedger].reverse().map(l=><details key={l.year+':'+l.month} className="border-t border-border text-sm"><summary className="min-h-11 py-3">{l.year}-{String(l.month).padStart(2,'0')} · {money(l.closingCash)}</summary>{Object.entries(l).filter(([k])=>!['year','month','closingCash'].includes(k)).map(([k,v])=><div key={k} className="flex justify-between py-1"><span className="text-muted">{k}</span><span>{money(v??0)}</span></div>)}</details>)}</Card>
    </div><div className="space-y-3"><Card className="space-y-3"><h2>{fa?'سیاست هزینه‌ها':'Expense policies'}</h2><label className="block space-y-1"><span>Camp · {money(calculateCampCost(getClubStars(c.reputation),guards.club.opexPolicies.preSeasonCampTier))}</span><select className="min-h-11 w-full rounded border border-border bg-background" disabled={locked||debt} value={guards.club.opexPolicies.preSeasonCampTier} onChange={e=>{const tier=e.target.value as CampTier;update(club=>{if(applyDebtModeGuards(club).debtMode)throw Error('Debt lock');return {...club,opexPolicies:{...club.opexPolicies,preSeasonCampTier:tier}};});}}>{CAMP_TIERS.map(t=><option key={t}>{t}</option>)}</select></label>
    <label className="block space-y-1"><span>Travel · {money(calculateTravelCost(getClubStars(c.reputation),guards.club.opexPolicies.travelTier))}</span><select className="min-h-11 w-full rounded border border-border bg-background" disabled={locked||debt} value={guards.club.opexPolicies.travelTier} onChange={e=>{const tier=e.target.value as TravelTier;update(club=>{if(applyDebtModeGuards(club).debtMode)throw Error('Debt lock');return {...club,opexPolicies:{...club.opexPolicies,travelTier:tier}};});}}>{TRAVEL_TIERS.map(t=><option key={t}>{t}</option>)}</select></label></Card>
    <Card className="space-y-2"><StadiumHero club={c}/><StadiumPitchPreview club={c}/><h2>{fa?'ورزشگاه':'Stadium'} L{c.stadiumLevel}/11</h2><p className="text-sm text-muted">{CLUB_OPEX_CONFIG[c.stadiumLevel].capacity.toLocaleString('en-US')} · {money(CLUB_OPEX_CONFIG[c.stadiumLevel].annualMaintenance)}/yr</p>
      {c.stadiumUpgradePending?<><Badge>Pending L{c.stadiumUpgradePending.targetLevel}</Badge><Button className="w-full" variant="danger" disabled={locked||world.calendar.dayIndex>=184} onClick={()=>setConfirm({kind:'cancel'})}>{fa?'لغو پیش از ژانویه (۸۵٪)':'Cancel before Jan 1 (85%)'}</Button></>:target&&<Button className="w-full" disabled={locked||debt||c.cash<CLUB_OPEX_CONFIG[target].upgradeCost} onClick={()=>setConfirm({kind:'order',visual:stadiumVisualRecipe(target,c.id)})}>L{target} · {money(CLUB_OPEX_CONFIG[target].upgradeCost)}</Button>}
    </Card>
    <Card className="space-y-3"><h2>{fa?'کارکنان':'Staff'}</h2>{departments.map(dept=>{const level=c.staffLevels[dept],up=(level+1) as StaffLevel;return <div key={dept} className="space-y-1 border-t border-border pt-2"><div className="flex justify-between"><span>{dept} L{level}</span><span className="text-muted text-sm">{money(STAFF_ANNUAL_WAGES[level][dept])}/yr</span></div><div className="flex gap-2"><Button variant="secondary" disabled={locked||level===1} onClick={()=>setConfirm({kind:'staff',dept,level:(level-1) as StaffLevel})}>{fa?'تنزل':'Downgrade'}</Button><Button disabled={locked||debt||level===5||c.cash<(STAFF_UPGRADE_COST[up]??Infinity)} onClick={()=>setConfirm({kind:'staff',dept,level:up})}>{fa?'ارتقا':'Upgrade'} {level<5?money(STAFF_UPGRADE_COST[up]):''}</Button></div></div>;})}</Card>
    </div></div><Modal open={!!confirm} onClose={()=>setConfirm(null)} title={fa?'تأیید تغییر مالی':'Confirm finance action'} footer={<Button className="w-full" busy={locked} onClick={run}>{fa?'تأیید':'Confirm'}</Button>}>{confirm?.kind==='staff'?(confirm.level>c.staffLevels[confirm.dept]?money(STAFF_UPGRADE_COST[confirm.level]):fa?'بدون بازپرداخت':'No refund'):confirm?.kind==='order'&&target?<div className="space-y-3"><p>Deposit: {money(CLUB_OPEX_CONFIG[target].upgradeCost)}</p><StadiumDesignPicker level={target} value={confirm.visual} onChange={visual=>setConfirm({kind:'order',visual})}/></div>:c.stadiumUpgradePending?money(c.stadiumUpgradePending.depositPaid*0.85):''}</Modal>
  </section>;
}
