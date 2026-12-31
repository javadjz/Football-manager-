import { useEffect, useState, type ReactNode } from 'react';
import { Button } from './Button';
import { registerOverlay } from './overlay';
import { menuArtwork, type MenuArtworkId } from '../artwork';
import { SceneArtwork, ScreenScene } from './SceneArtwork';
import { audioAdapter } from '@/audio/audioAdapter';

export interface HubEntry {
  id:string; title:string; english:string; description:string; detail:string; motif:string; screen:ReactNode; artwork?:MenuArtworkId;
}
/** Real navigation into existing game screens, with hardware back returning to the hub. */
export function ClubHub({entries,fa}:{entries:readonly HubEntry[];fa:boolean}) {
  const [selected,setSelected]=useState<string|null>(null);
  const current=entries.find(e=>e.id===selected);
  useEffect(()=>{
    if(!current)return;
    return registerOverlay(()=>setSelected(null));
  },[current?.id]);
  if(current)return <section className="space-y-2">
    <Button variant="ghost" onClick={()=>setSelected(null)}>{fa?'بازگشت به منو':'Back to menu'}</Button>
    {current.artwork?<ScreenScene src={menuArtwork(current.artwork)}>{current.screen}</ScreenScene>:current.screen}
  </section>;
  return <section className="club-hub" aria-label={fa?'بخش‌های مدیریت':'Management sections'}>
    {entries.map(entry=><button type="button" className="club-hub-card touch-manipulation" key={entry.id} onClick={()=>{audioAdapter.playSfx('ui_tap');setSelected(entry.id);}}>
      {entry.artwork?<><SceneArtwork src={menuArtwork(entry.artwork)} className="hub-photograph -z-10"/><span aria-hidden="true" className="hub-photo-shade absolute inset-0 -z-10"/></>:<span className="hub-motif" aria-hidden="true">{entry.motif}</span>}
      <span><strong className="block text-xl font-bold text-gold-strong">{entry.title}</strong>{fa&&<span className="text-xs uppercase tracking-wide text-muted">{entry.english}</span>}<span className="mt-2 block text-sm text-muted">{entry.description}</span></span>
      <span className="hub-action flex items-center justify-between gap-2"><span>{entry.detail}</span><span aria-hidden="true">{fa?'←':'→'}</span></span>
    </button>)}
  </section>;
}
