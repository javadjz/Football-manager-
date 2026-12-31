import manifest from '../../../assets/portraits/manifest.json';
import { hashString } from '../../engine/rng';
import type { ClubColors, Player, RegionBucket } from '../../engine/types';

type AgeBand = 'youth_16_20' | 'adult_21_29' | 'veteran_30_plus';
export interface PortraitEntry {
  id: string;
  mode: 'real' | 'fictional' | 'silhouettes';
  path: string;
  regionBucket?: RegionBucket;
  ageBand?: AgeBand;
  variantGroupId?: string;
  playerId?: string;
}
export type PortraitPlayer = Pick<Player, 'id' | 'age' | 'portrait' | 'generation'>;
export interface ResolvedPortrait {
  id: string;
  url?: string;
  kind: 'real' | 'fictional' | 'silhouette';
  colors: ClubColors;
  number: number;
}
const ageBand = (age: number): AgeBand => age <= 20 ? 'youth_16_20' : age <= 29 ? 'adult_21_29' : 'veteran_30_plus';
const group = (e: PortraitEntry) => e.variantGroupId || e.id;
const assets = import.meta.glob<string>('/assets/portraits/**/*.{webp,png}', { eager: true, query: '?url&no-inline', import: 'default' });

export class PortraitResolver {
  private cache = new Map<string, ResolvedPortrait>();
  private entries: PortraitEntry[];
  constructor(entries: readonly PortraitEntry[], private readonly pathUrl: (path: string) => string | undefined, private readonly capacity = 192) {
    if (!Number.isInteger(capacity) || capacity < 1) throw new RangeError('Portrait cache capacity');
    this.entries = entries.filter(e => /^[a-zA-Z0-9_/-]+\.(webp|png)$/.test(e.path) && !e.path.includes('..'))
      .sort((a,b) => a.id.localeCompare(b.id));
  }
  get cacheSize() { return this.cache.size; }
  clear() { this.cache.clear(); }
  /** Resolve the complete scope in stable order, reserving explicit identities before free catalog choices. */
  resolveRoster(players: readonly PortraitPlayer[], scope: string, colors: ClubColors): Map<string, ResolvedPortrait> {
    const ordered = [...new Map(players.map(p => [p.id,p])).values()].sort((a,b)=>a.id.localeCompare(b.id));
    const signature = JSON.stringify([scope, colors, ordered.map(p=>[p.id,p.age,p.generation,p.portrait])]);
    const used = new Set<string>();
    const result = new Map<string, ResolvedPortrait>();
    const explicit = (p: PortraitPlayer) => this.entries.find(e => e.mode !== 'silhouettes' &&
      (p.generation > 0 ? e.mode === 'fictional' : e.mode === p.portrait.portraitType) &&
      (e.id === p.portrait.portraitCatalogId || (e.mode === 'real' && e.playerId === p.id)));
    const prioritized = [...ordered].sort((a,b)=>Number(!!explicit(b))-Number(!!explicit(a)));
    for (const p of prioritized) {
      const key = signature + ':' + p.id;
      const cached = this.cache.get(key);
      if (cached) {
        this.cache.delete(key); this.cache.set(key,cached);
        result.set(p.id,cached);
        const entry = this.entries.find(e=>e.id===cached.id);
        if (cached.kind !== 'silhouette' && entry) used.add(group(entry));
        continue;
      }
      const ref = p.portrait;
      const number = ordered.findIndex(x=>x.id===p.id)+1;
      const band = p.generation > 0 && p.age <= 20 ? 'youth_16_20' : ageBand(p.age);
      const available = (e: PortraitEntry) => !used.has(group(e)) && !!this.pathUrl(e.path);
      let chosen: PortraitEntry | undefined;
      if (ref.isPortraitRevealed) {
        const direct = explicit(p);
        const variant = direct?.variantGroupId || ref.variantGroupId;
        if (variant && this.entries.filter(e=>e.variantGroupId===variant).length > 1) {
          chosen = this.entries.find(e=>e.variantGroupId===variant && e.ageBand===band && available(e) &&
            (p.generation > 0 ? e.mode==='fictional' : e.mode===ref.portraitType));
        }
        if (!chosen && direct && available(direct) && !(p.generation>0 && p.age<=20 && direct.ageBand!=='youth_16_20')) chosen=direct;
        if (!chosen) {
          const candidates = this.entries.filter(e=>e.mode==='fictional' && e.regionBucket===ref.regionBucket &&
            (!e.ageBand || e.ageBand===band) && available(e) && (p.generation===0 || p.age>20 || e.ageBand==='youth_16_20'));
          candidates.sort((a,b)=>hashString(scope,p.id,a.id)-hashString(scope,p.id,b.id)||a.id.localeCompare(b.id));
          chosen=candidates[0];
        }
      }
      const silhouetteId = 'sil_0'+(hashString(p.id)%3+1);
      const fallback=this.entries.find(e=>e.id===silhouetteId && e.mode==='silhouettes');
      const value: ResolvedPortrait = chosen && chosen.mode!=='silhouettes'
        ? {id:chosen.id,url:this.pathUrl(chosen.path),kind:chosen.mode,colors,number}
        : {id:silhouetteId,url:fallback?this.pathUrl(fallback.path):undefined,kind:'silhouette',colors,number};
      if (chosen) used.add(group(chosen));
      result.set(p.id,value);
      this.cache.set(key,value);
      while(this.cache.size>this.capacity) {
        const oldest=this.cache.keys().next().value;
        if(oldest!==undefined)this.cache.delete(oldest);
      }
    }
    return result;
  }
}
export const portraitResolver = new PortraitResolver(manifest.entries as PortraitEntry[], path=>assets['/assets/portraits/'+path]);
