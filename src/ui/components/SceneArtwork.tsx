import type { ReactNode } from 'react';
import { stadiumArtwork } from '../artwork';
import type { Club } from '@/engine/types/club';

/** Decorative photograph with a solid-color fallback and noninteractive overlay. */
export function SceneArtwork({src,className=''}:{src:string;className?:string}) {
  return <img alt="" aria-hidden="true" src={src} decoding="async" loading="eager"
    className={'pointer-events-none absolute inset-0 h-full w-full object-cover '+className}
    onError={e=>{e.currentTarget.style.visibility='hidden';}}/>;
}
export function ScreenScene({src,children}:{src:string;children:ReactNode}) {
  return <div className="screen-scene relative isolate">
    <div aria-hidden="true" className="pointer-events-none sticky top-14 -z-10 h-0">
      <div className="scene-backdrop absolute inset-x-0 top-0 h-[65dvh] overflow-hidden rounded-xl">
        <SceneArtwork src={src}/><div className="absolute inset-0 bg-background/75"/>
      </div>
    </div>
    {children}
  </div>;
}
export function StadiumHero({club,children}:{club:Club;children?:ReactNode}) {
  const stadium=stadiumArtwork(club);
  return <section className="stadium-hero relative isolate min-h-36 overflow-hidden rounded-lg border border-border bg-panel-deep" aria-label="Home stadium">
    <SceneArtwork key={stadium.level} src={stadium.url}/>
    <div className="stadium-caption relative flex min-h-36 flex-col justify-end gap-1 p-3">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div><h2 className="text-sm font-bold text-gold-strong">Home Stadium · Level {stadium.level}</h2><p className="text-xs text-foreground tabular-nums">{stadium.capacity.toLocaleString('en-US')} seats</p></div>
        {club.stadiumUpgradePending&&<span className="rounded border border-border bg-background/80 px-2 py-1 text-xs text-gold">Level {club.stadiumUpgradePending.targetLevel} upgrade · July 1</span>}
      </div>
      {children}
    </div>
  </section>;
}
