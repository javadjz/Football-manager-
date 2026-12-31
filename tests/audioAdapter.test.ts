import { describe, expect, it, vi } from 'vitest';
import { PooledAudioAdapter } from '../src/audio/audioAdapter';
import { getPreferences, updatePreferences } from '../src/ui/preferences';
describe('audio adapter',()=>{
  it('handles absent files silently and bounds concurrent clips',()=>{
    updatePreferences({audio:true,volume:.7});
    const clips: {paused:boolean;ended:boolean;volume:number;currentTime:number;play:ReturnType<typeof vi.fn>;pause:ReturnType<typeof vi.fn>;addEventListener:ReturnType<typeof vi.fn>;removeAttribute:ReturnType<typeof vi.fn>;load:ReturnType<typeof vi.fn>}[]=[];
    const factory=vi.fn(()=>{
      const clip={paused:true,ended:false,volume:0,currentTime:0,play:vi.fn(async()=>{clip.paused=false;}),pause:vi.fn(()=>{clip.paused=true;}),addEventListener:vi.fn(),removeAttribute:vi.fn(),load:vi.fn()};
      clips.push(clip);
      return clip as unknown as HTMLAudioElement;
    });
    const adapter=new PooledAudioAdapter(p=>p==='ui_tap.ogg'?p:undefined,factory,2);
    try {
      adapter.playSfx('card');expect(factory).not.toHaveBeenCalled();
      adapter.playSfx('ui_tap');adapter.playSfx('ui_tap');adapter.playSfx('ui_tap');
      expect(factory).toHaveBeenCalledTimes(2);
      adapter.setVolume(.4);expect(clips[0]?.volume).toBe(.4);
      adapter.setMuted(true);expect(clips[0]?.paused).toBe(true);expect(getPreferences().volume).toBe(.4);
      adapter.playSfx('ui_tap');expect(clips[0]?.play).toHaveBeenCalledTimes(1);
      adapter.setMuted(false);adapter.playSfx('ui_tap');expect(clips[0]?.play).toHaveBeenCalledTimes(2);
    } finally {adapter.dispose();updatePreferences({audio:true,volume:.7});}
  });
});
