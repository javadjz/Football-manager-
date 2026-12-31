import manifest from '../../assets/audio/manifest.json';
import type { AudioAdapter } from '../engine/interfaces';
import { getPreferences, subscribePreferences, updatePreferences } from '../ui/preferences';

const urls = import.meta.glob<string>('/assets/audio/**/*.ogg', { eager: true, query: '?url&no-inline', import: 'default' });
type SoundId = keyof typeof manifest.sounds;
export type { SoundId };
const paths: Record<string,string> = manifest.sounds;
type AudioFactory = (url: string) => HTMLAudioElement;

/** Browser-only, bounded playback pools. Missing assets or denied playback are silent. */
export class PooledAudioAdapter implements AudioAdapter {
  private pools = new Map<string, HTMLAudioElement[]>();
  private disabled = new Set<string>();
  private unsubscribe: () => void;
  private disposed = false;
  private readonly visibility = () => { if (typeof document !== 'undefined' && document.hidden) this.pauseAll(); };
  constructor(
    private readonly resolve = (path: string) => urls['/assets/audio/'+path],
    private readonly factory: AudioFactory = url => new Audio(url),
    private readonly poolSize = 3,
  ) {
    if (!Number.isInteger(poolSize) || poolSize < 1) throw new RangeError('Audio pool size');
    this.unsubscribe = subscribePreferences(() => {
      const prefs = getPreferences();
      if (!prefs.audio || prefs.volume === 0) this.pauseAll();
      for (const pool of this.pools.values()) for (const clip of pool) clip.volume = prefs.volume;
    });
    if (typeof document !== 'undefined') document.addEventListener('visibilitychange',this.visibility);
  }
  playSfx(soundId: string): void {
    const prefs = getPreferences();
    if (this.disposed || !prefs.audio || prefs.volume === 0 || this.disabled.has(soundId) ||
      (typeof document !== 'undefined' && document.hidden)) return;
    if (!Object.hasOwn(paths,soundId)) return;
    const path = paths[soundId];
    if (!path || !/^[\w/-]+\.ogg$/.test(path)) return;
    const url = this.resolve(path);
    if (!url) return;
    try {
      const pool = this.pools.get(soundId) ?? [];
      this.pools.set(soundId,pool);
      let clip = pool.find(a=>a.paused || a.ended);
      if (!clip && pool.length < this.poolSize) {
        clip = this.factory(url);
        clip.preload = 'auto';
        clip.addEventListener('error',()=>{ this.disabled.add(soundId); },{once:true});
        pool.push(clip);
      }
      if (!clip) return;
      clip.volume = prefs.volume;
      clip.currentTime = 0;
      void clip.play().catch(()=>{/* user gesture restrictions and missing assets are non-fatal */});
    } catch { /* browser audio unavailable */ }
  }
  setVolume(volume: number): void {
    if (Number.isFinite(volume)) updatePreferences({volume:Math.max(0,Math.min(1,volume))});
  }
  setMuted(muted: boolean): void { updatePreferences({audio:!muted}); }
  pauseAll(): void {
    for (const pool of this.pools.values()) for (const clip of pool) {
      try { clip.pause(); clip.currentTime=0; } catch { /* unavailable media */ }
    }
  }
  dispose(): void {
    if (this.disposed) return;
    this.disposed=true;
    this.pauseAll();
    for (const pool of this.pools.values()) for (const clip of pool) {
      clip.removeAttribute('src'); clip.load();
    }
    this.pools.clear();
    this.unsubscribe();
    if (typeof document !== 'undefined') document.removeEventListener('visibilitychange',this.visibility);
  }
}
export const audioAdapter = new PooledAudioAdapter();
