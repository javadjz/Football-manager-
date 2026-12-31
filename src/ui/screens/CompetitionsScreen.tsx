import { useMemo, useState } from 'react';
import { archiveSeason } from '@/engine/rules/seasonSchedule';
import type { StandingsRow, WorldState, MatchFixture, MatchResult, KnockoutRound, KnockoutFixturePlan } from '@/engine/types';
import { getLocale } from '@/i18n';
import { Badge, Card, EmptyState, Tabs } from '../components';
import { gameStore, useGameStore, type GameStore } from '../hooks/useGameStore';

type Tab='league'|'cup'|'ucl'|'awards';
function Standings({rows,world}:{rows:readonly StandingsRow[];world:WorldState}){
  return <div className="overflow-x-auto"><table className="w-full text-xs tabular-nums"><thead className="text-muted"><tr>{['#','Club','P','W','D','L','GD','Pts'].map(h=><th key={h} className="p-1 text-start">{h}</th>)}</tr></thead><tbody>{rows.map((r,i)=><tr key={r.clubId} className={'border-t border-border '+(r.clubId===world.playerClubId?'text-info':'')}><td className="p-1">{i+1}</td><td className="p-1 min-w-20">{world.clubs[r.clubId]?.shortName??r.clubId}</td>{[r.played,r.won,r.drawn,r.lost,r.goalDifference,r.points].map((n,j)=><td key={j} className="p-1">{n}</td>)}</tr>)}</tbody></table></div>;
}
function Fixtures({fixtures,results,world}:{fixtures:readonly MatchFixture[];results:Record<string,MatchResult>;world:WorldState}){
  const [all,setAll]=useState(false),sorted=[...fixtures].sort((a,b)=>a.dayIndex-b.dayIndex),rows=all?sorted:sorted.filter(f=>f.dayIndex>=world.calendar.dayIndex).slice(0,20);
  return <Card className="space-y-2"><h3 className="font-medium">Fixtures</h3><button className="min-h-11 text-sm text-muted" onClick={()=>setAll(v=>!v)}>{all?'Upcoming only':'Show full schedule'}</button>{rows.map(f=>{const r=results[f.id];return <div key={f.id} className="grid grid-cols-[auto_1fr_auto_1fr] gap-2 border-t border-border py-2 text-sm"><span className="text-muted">{f.dayIndex}·{f.slot}</span><span className="truncate">{world.clubs[f.homeClubId]?.shortName}</span><span>{r?r.homeScore+'–'+r.awayScore:'—'}{r?.penalties?' (P)':''}</span><span className="truncate text-end">{world.clubs[f.awayClubId]?.shortName}</span></div>;})}</Card>;
}
function Bracket({rounds,plans,fixtures,results,world}:{rounds:KnockoutRound[];plans:KnockoutFixturePlan[];fixtures:MatchFixture[];results:Record<string,MatchResult>;world:WorldState}){
  const name=(p:KnockoutFixturePlan['home'])=>p.kind==='club'?world.clubs[p.clubId]?.shortName:p.kind==='group'?p.groupId+' #'+p.rank:'Winner '+p.tieId;
  return <div className="space-y-2">{rounds.map(round=><Card key={round.id} className="space-y-1"><h3 className="text-sm font-medium">{round.id}</h3>{plans.filter(p=>round.fixtureIds.includes(p.id)).map(p=>{const f=fixtures.find(f=>f.id===p.id),r=results[p.id];return <div className="grid grid-cols-[1fr_auto_1fr] text-xs gap-1 border-t border-border py-2" key={p.id}><span>{f?world.clubs[f.homeClubId]?.shortName:name(p.home)}</span><span>{r?r.homeScore+'–'+r.awayScore:'—'}</span><span className="text-end">{f?world.clubs[f.awayClubId]?.shortName:name(p.away)}</span></div>;})}</Card>)}</div>;
}
export function CompetitionsScreen({store=gameStore}:{store?:GameStore}){
  const{world}=useGameStore(store),fa=getLocale()==='fa',[tab,setTab]=useState<Tab>('league'),[leagueId,setLeagueId]=useState(''),[season,setSeason]=useState(0);
  const current=useMemo(()=>world?archiveSeason(world.competitions,world.calendar.season):null,[world]);
  if(!world||!current)return <EmptyState title={fa?'بازی فعال نیست':'No active career'}/>;
  const league=world.competitions.leagues[leagueId||world.clubs[world.playerClubId]!.leagueId]!,cup=Object.values(world.competitions.cups).find(c=>c.leagueId===league.id),ucl=world.competitions.ucl;
  const history=world.seasonHistory??[],archive=history.find(s=>s.season===season),stats=archive??current;
  const rank=(award:'goals'|'averageRating')=>Object.entries(stats.playerStats).sort((a,b)=>b[1][award]-a[1][award]||b[1].appearances-a[1].appearances||a[0].localeCompare(b[0])).slice(0,10);
  return <section className="space-y-3"><h1 className="text-xl font-semibold">{fa?'مسابقات':'Competitions'}</h1>
    <div className="grid grid-cols-2 gap-2"><select className="min-h-11 rounded border border-border bg-background px-2" value={league.id} onChange={e=>setLeagueId(e.target.value)}>{Object.values(world.competitions.leagues).map(l=><option key={l.id} value={l.id}>{l.name}</option>)}</select><select className="min-h-11 rounded border border-border bg-background px-2" value={season} onChange={e=>setSeason(Number(e.target.value))}><option value={0}>{fa?'فصل جاری':'Current season'}</option>{history.map(s=><option key={s.season} value={s.season}>S{s.season}</option>)}</select></div>
    <Tabs<Tab> label="Competitions" value={tab} onChange={setTab} items={[
      {id:'league',label:fa?'لیگ':'League',panel:<div className="space-y-2"><Card><Standings rows={archive?.standings[league.id]??league.standings} world={world}/></Card>{!archive&&<Fixtures key={league.id} fixtures={league.fixtures} results={league.results} world={world}/>}</div>},
      {id:'cup',label:fa?'جام':'Cup',panel:archive?<Card>{fa?'قهرمان':'Winner'}: {world.clubs[archive.cupWinners[cup?.id??'']??'']?.name??'—'}</Card>:cup?<Bracket rounds={cup.knockoutRounds} plans={cup.knockoutPlans} fixtures={cup.fixtures} results={cup.results} world={world}/>:<EmptyState title="No cup"/>},
      {id:'ucl',label:'UCL',panel:archive?<Card>{fa?'قهرمان':'Winner'}: {world.clubs[archive.uclWinner??'']?.name??'—'}</Card>:ucl?<div className="space-y-2">{ucl.pots.map((pot,i)=><details key={i} className="rounded border border-border p-3"><summary className="min-h-11 py-2">Pot {i+1}</summary><p className="text-sm">{pot.map(id=>world.clubs[id]?.shortName).join(' · ')}</p></details>)}{ucl.groups.map(g=><Card key={g.id}><h3>{g.id}</h3><Standings rows={g.standings} world={world}/></Card>)}<Bracket rounds={ucl.knockoutRounds} plans={ucl.knockoutPlans} fixtures={ucl.fixtures} results={ucl.results} world={world}/><Fixtures fixtures={ucl.fixtures} results={ucl.results} world={world}/></div>:<EmptyState title="No UCL"/>},
      {id:'awards',label:fa?'جوایز':'Awards',panel:<div className="space-y-2">{(['goals','averageRating'] as const).map(key=><Card key={key} className="space-y-2"><h3>{key==='goals'?'Golden Boot':"Ballon d’Or"}</h3>{rank(key).map(([id,s],i)=><div key={id} className="flex justify-between gap-2 text-sm"><span>{i+1}. {world.players[id]?.name??id}</span><Badge>{s[key].toFixed(key==='goals'?0:2)}</Badge></div>)}</Card>)}<Card className="space-y-2"><h3>{fa?'تاریخچه جوایز':'Award history'}</h3>{world.awards.map(a=><p key={a.id} className="text-sm">S{a.season} · {a.award} · {world.players[a.playerId]?.name??a.playerId}</p>)}</Card></div>}
    ]}/>
  </section>;
}
