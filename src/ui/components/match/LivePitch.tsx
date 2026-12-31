import { POSITION_LINE } from '@/engine/config/ovrWeights';
import { calculateEffectiveOVR } from '@/engine/math/ovr';
import type { MatchTeamContext, Side } from '@/engine/match/context';
import type { WorldState } from '@/engine/types';
import { PlayerPortrait, resolvePlayerPortraits } from '../PlayerPortrait';

const lines=['GK','DEF','MID','ATK'] as const;
/** Positional overview of the current XI; engine emits minute events, not tracking coordinates. */
export function LivePitch({home,away,world,ownerSide,interactive,onPlayer}:{home:MatchTeamContext;away:MatchTeamContext;world:WorldState;ownerSide:Side;interactive:boolean;onPlayer:(id:string)=>void}) {
  const resolved=resolvePlayerPortraits(world,[...home.xi,...away.xi].map(a=>a.player));
  return <div dir="ltr" className="football-pitch relative isolate grid min-h-[230px] grid-cols-8 items-stretch gap-1 overflow-hidden rounded-lg border border-border px-2 py-3" aria-label="Current positional lineups">
    <div aria-hidden="true" className="pointer-events-none absolute inset-2 -z-10 border border-white/60"><span className="absolute inset-y-0 left-1/2 border-l border-white/50"/><span className="absolute left-1/2 top-1/2 h-16 w-16 -translate-x-1/2 -translate-y-1/2 rounded-full border border-white/50"/><span className="absolute inset-y-1/4 left-0 w-[12%] border-y border-r border-white/50"/><span className="absolute inset-y-1/4 right-0 w-[12%] border-y border-l border-white/50"/></div>
    {([['home',home,lines],['away',away,[...lines].reverse()]] as const).flatMap(([side,team,groups])=>groups.map(group=><div key={side+group} className="flex min-w-0 flex-col items-center justify-evenly gap-1">
      {team.xi.filter(a=>POSITION_LINE[a.position]===group).map(a=><button
        key={a.player.id} type="button" disabled={!interactive||side!==ownerSide} onClick={()=>onPlayer(a.player.id)}
        aria-label={a.player.name+' '+a.position+' '+Math.round(a.stamina)+'%'} className={'flex min-h-11 w-full max-w-[4rem] flex-col items-center justify-center rounded px-0.5 py-0.5 text-center text-[9px] leading-tight '+(side===ownerSide?'bg-gold text-background':'bg-panel-deep text-foreground')+' disabled:cursor-default'}>
        <PlayerPortrait player={a.player} world={world} resolved={resolved.get(a.player.id)} className="w-5"/>
        <span className="font-bold">{a.position} {calculateEffectiveOVR(a.player,a.position).ovr}</span>
        <span className="max-w-full truncate">{a.player.name.split(' ').at(-1)}</span>
        <span className="mt-0.5 h-1 w-full overflow-hidden rounded bg-black/30"><span className={'block h-full '+(a.stamina<=40?'bg-critical':'bg-info')} style={{width:Math.max(0,Math.min(100,a.stamina))+'%'}}/></span>
      </button>)}
    </div>))}
  </div>;
}
