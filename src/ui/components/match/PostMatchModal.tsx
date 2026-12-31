import { postMatch } from '@/engine/match/postMatch';
import type { MatchFixture, MatchResult, WorldState } from '@/engine/types';
import { getLocale } from '@/i18n';
import { Badge, Button, Card, Modal } from '..';
import { useMemo } from 'react';

export function PostMatchModal({ world, fixture, result, busy, onClose, onConfirm }: {
  world: WorldState; fixture: MatchFixture; result: MatchResult | null; busy: boolean; onClose: () => void; onConfirm: () => void;
}) {
  const fa = getLocale() === 'fa', preview = useMemo(()=>result?postMatch(world,fixture,result):null,[world,fixture,result]);
  if (!preview) return null;
  const r = preview.result, id = world.playerClubId, prior = world.clubs[id]!.currentMonthAccrued, after = preview.state.clubs[id]!.currentMonthAccrued;
  const cash = (value:number) => '€'+value.toFixed(3)+'M';
  const name = (playerId?:string|null)=>playerId?world.players[playerId]?.name??playerId:'—';
  const fields = [['xG','xG'],['shots',fa?'شوت':'Shots'],['shotsOnTarget',fa?'در چهارچوب':'On target'],['possession',fa?'مالکیت':'Possession'],['passes',fa?'پاس':'Passes'],['corners',fa?'کرنر':'Corners'],['fouls',fa?'خطا':'Fouls'],['yellowCards',fa?'زرد':'Yellow'],['redCards',fa?'قرمز':'Red'],['saves',fa?'مهار':'Saves']] as const;
  return <Modal open onClose={onClose} dismissible={!busy} title={fa?'پایان بازی':'Full time'} footer={<Button className="w-full" busy={busy} onClick={onConfirm}>{fa?'ثبت نتیجه و ادامه':'Save & advance'}</Button>}>
    <div className="space-y-3">
      <Card className="text-center space-y-2"><div className="grid grid-cols-3 items-center gap-2"><span>{world.clubs[fixture.homeClubId]?.shortName}</span><strong className="text-3xl" dir="ltr">{r.homeScore}–{r.awayScore}</strong><span>{world.clubs[fixture.awayClubId]?.shortName}</span></div>{r.penalties&&<p>PEN {r.penalties.home}–{r.penalties.away}</p>}<Badge tone="info">MotM · {name(r.motmPlayerId)}</Badge></Card>
      <Card className="space-y-2">{fields.map(([key,title])=><div key={key} className="grid grid-cols-3 gap-2 text-center text-sm"><span>{r.stats.home[key].toFixed(key==='xG'?2:0)}</span><span className="text-muted">{title}</span><span>{r.stats.away[key].toFixed(key==='xG'?2:0)}</span></div>)}</Card>
      <Card className="space-y-2"><h3>{fa?'نمرات بازیکنان':'Player ratings'}</h3>{[...r.playerLines].filter(l=>l.clubId===id).sort((a,b)=>b.rating-a.rating).map(l=><div key={l.playerId} className="flex justify-between gap-2 text-sm"><span>{name(l.playerId)} · {l.position}</span><Badge>{l.rating.toFixed(1)}</Badge></div>)}</Card>
      <Card className="space-y-1 text-sm"><h3>{fa?'دفتر مالی بازی':'Match ledger'}</h3><div>{fa?'درآمد':'Revenue'}: {cash(after.income-prior.income)}</div><div>{fa?'عملیات ورزشگاه':'Matchday ops'}: {cash(after.stadiumExpenses-prior.stadiumExpenses)}</div><div>{fa?'سفر':'Travel'}: {cash(after.travelExpenses-prior.travelExpenses)}</div><div>{fa?'بازتوانی':'Rehab'}: {cash(after.otherExpenses-prior.otherExpenses)}</div></Card>
      <Card className="space-y-1 text-sm"><h3>{fa?'مصدومیت‌ها':'Injuries'}</h3>{r.events.filter(e=>e.type==='injury'&&e.clubId===id).map(e=><p key={e.id}>{name(e.playerId)} · {String(e.payload?.severity??'')} · {String(e.payload?.days??0)}d</p>)}{!r.events.some(e=>e.type==='injury'&&e.clubId===id)&&<p className="text-muted">—</p>}</Card>
      {!!r.scoutingNotes?.length&&<Card className="space-y-1 text-sm"><h3>{fa?'یادداشت استعدادیابی':'Free scouting notes'}</h3>{r.scoutingNotes.map(id=><p key={id}>{name(id)}</p>)}</Card>}
    </div>
  </Modal>;
}
