import { useMemo, useState } from 'react';
import { portraitResolver, type ResolvedPortrait } from '@/game/portraits/portraitResolver';
import { resolveCatalogLayers, resolveCatalogFrame } from '@/game/portraits/catalogRecipe';
import { FictionalPortrait } from '@/game/portraits/FictionalPortrait';
import type { Player, PortraitRef, WorldState } from '@/engine/types';

const neutral = {primary:'#15151a',secondary:'#8e8e96'};

/** Resolve whole club/country scope so filtered lists and profile views agree on identities. */
export function resolvePlayerPortraits(world: WorldState, players: readonly Player[]): Map<string,ResolvedPortrait> {
  const scopes=new Map<string,Player[]>();
  for(const p of players) scopes.set(p.clubId ?? 'country:'+p.nationality,[]);
  for(const p of Object.values(world.players)) {
    const key=p.clubId ?? 'country:'+p.nationality;
    if(p.clubId || p.portrait.isPortraitRevealed) scopes.get(key)?.push(p);
  }
  for(const p of players) {
    const roster=scopes.get(p.clubId ?? 'country:'+p.nationality)!;
    if(!roster.some(x=>x.id===p.id))roster.push(p);
  }
  const result=new Map<string,ResolvedPortrait>();
  for(const [scope,roster] of scopes) {
    const colors=world.clubs[scope]?.colors??neutral;
    for(const [id,resolved] of portraitResolver.resolveRoster(roster,scope,colors))result.set(id,resolved);
  }
  return result;
}

function CatalogLayers({urls}:{urls:readonly string[]}) {
  const [ready,setReady]=useState<readonly string[]>([]);
  const [failed,setFailed]=useState(false);
  return <div aria-hidden="true" className={'absolute inset-0 bg-background transition-opacity duration-300 '+(!failed&&ready.length===urls.length?'opacity-100':'opacity-0')}>
    {urls.map(url=><img key={url} src={url} alt="" decoding="async" loading="lazy"
      onLoad={()=>setReady(old=>old.includes(url)?old:[...old,url])} onError={()=>setFailed(true)}
      className="absolute inset-0 h-full w-full object-contain"/>)}
  </div>;
}

export function PlayerPortrait({player,world,resolved,className='',resolvePortraitUrl,cardFrame=false}: {
  player:Player;world:WorldState;resolved?:ResolvedPortrait;className?:string;
  resolvePortraitUrl?:(ref:PortraitRef)=>string|undefined;cardFrame?:boolean;
}) {
  const identity=useMemo(()=>resolved??resolvePlayerPortraits(world,[player]).get(player.id),[resolved,world,player]);
  const url=(player.portrait.isPortraitRevealed?resolvePortraitUrl?.(player.portrait):undefined)??identity?.url;
  const layers=useMemo(()=>url?undefined:resolveCatalogLayers(player,identity?.colors),[url,player,identity?.colors]);
  const frame=cardFrame && player.portrait.isPortraitRevealed?resolveCatalogFrame(player):undefined;
  const [loaded,setLoaded]=useState<string>();
  const [failed,setFailed]=useState<string>();
  const ready=!!url&&loaded===url&&failed!==url;
  return <div className={'relative aspect-[384/440] shrink-0 overflow-hidden rounded-md bg-background '+className} role="img" aria-label={player.name}>
    <div className={'absolute inset-0 transition-opacity duration-300 motion-reduce:transition-none '+(ready?'opacity-0':'opacity-100')}>
      <FictionalPortrait player={player} colors={identity?.colors??neutral} number={identity?.number} className="w-full"/>
    </div>
    {url&&failed!==url&&<img key={url} alt="" aria-hidden="true" loading="lazy" decoding="async" src={url} onLoad={()=>setLoaded(url)} onError={()=>setFailed(url)}
      className={'absolute inset-0 h-full w-full object-contain transition-opacity duration-300 motion-reduce:transition-none '+(ready?'opacity-100':'opacity-0')}/>}
    {layers&&<CatalogLayers key={layers.join('|')} urls={layers}/>}
    <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 bottom-0 h-[12%] bg-gradient-to-t from-background to-transparent"/>
    {frame&&<img aria-hidden="true" alt="" src={frame} loading="lazy" decoding="async" className="pointer-events-none absolute inset-0 h-full w-full object-fill"/>}
  </div>;
}
