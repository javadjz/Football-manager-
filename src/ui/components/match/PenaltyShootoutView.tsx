import { useEffect, useState } from 'react';
import { calculatePenaltyScore } from '@/engine/math/rating';
import type { MatchTeamContext } from '@/engine/match/context';
import type { MatchResult, WorldState } from '@/engine/types';
import { getLocale } from '@/i18n';
import { Badge, Button, Card } from '..';

export function PenaltyShootoutView({ result, team, world, homeClubId, awayClubId, animate = true }: {
  result: MatchResult; team: MatchTeamContext; world: WorldState; homeClubId: string; awayClubId: string; animate?: boolean;
}) {
  const fa = getLocale() === 'fa';
  const kicks = result.events.filter(e=>e.type==='shootout');
  const [shown, setShown] = useState(animate ? 0 : kicks.length);
  const rank = [...team.xi].sort((a,b)=>calculatePenaltyScore(b.player,b.stamina,team.club.staffLevels.analyst)-calculatePenaltyScore(a.player,a.stamina,team.club.staffLevels.analyst)||a.player.id.localeCompare(b.player.id));
  useEffect(()=>{
    if (shown>=kicks.length || document.hidden) return;
    let timer:number|undefined;
    const schedule=()=>{ if(timer!==undefined) window.clearTimeout(timer); if(!document.hidden) timer=window.setTimeout(()=>setShown(x=>x+1),550); };
    schedule(); document.addEventListener('visibilitychange',schedule);
    return()=>{if(timer!==undefined)window.clearTimeout(timer);document.removeEventListener('visibilitychange',schedule);};
  },[shown,kicks.length]);
  const visible = kicks.slice(0,shown), score = (id:string)=>visible.filter(e=>e.clubId===id && e.payload?.scored).length;
  return <Card className="space-y-3">
    <h3 className="font-medium">{fa?'ضربات پنالتی':'Penalty shootout'}</h3>
    <div className="grid grid-cols-3 text-center items-center"><span>{world.clubs[homeClubId]?.shortName}</span><strong className="text-2xl" dir="ltr">{score(homeClubId)}–{score(awayClubId)}</strong><span>{world.clubs[awayClubId]?.shortName}</span></div>
    <details><summary className="min-h-11 cursor-pointer py-3 text-sm">{fa?'ترتیب پیشنهادی آنالیزور':'Analyst ranked takers'}</summary>
      {rank.map((a,i)=><div key={a.player.id} className="flex justify-between text-sm py-1"><span>{i+1}. {a.player.name}</span><span>{Math.round(calculatePenaltyScore(a.player,a.stamina,team.club.staffLevels.analyst))}</span></div>)}
    </details>
    <div role="log" className="max-h-40 overflow-auto space-y-1">{visible.map(e=><div key={e.id} className="flex justify-between items-center gap-2 text-sm"><span>{world.players[e.playerId??'']?.name ?? '—'}</span><Badge tone={e.payload?.scored?'info':'critical'}>{e.payload?.scored?(fa?'گل':'Goal'):(fa?'ناموفق':'Miss')}</Badge></div>)}</div>
    {shown<kicks.length&&<Button variant="secondary" className="w-full" onClick={()=>setShown(kicks.length)}>{fa?'نمایش همه':'Show all kicks'}</Button>}
  </Card>;
}
