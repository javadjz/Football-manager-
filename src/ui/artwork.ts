import catalog from '../../assets/backgrounds/stadium_catalog.json';
import { stadiumVisualRecipe } from '@/engine/rules/visualCatalog';
import { CLUB_OPEX_CONFIG } from '@/engine/config/opex';
import type { Club } from '@/engine/types/club';

// Vite emits these as separate files, bundled offline with dist. Never put URLs or
// binary content in WorldState, and never randomly select a stadium.
const artwork = import.meta.glob<string>('../../assets/backgrounds/**/*.webp', {
  eager: true, query: '?url&no-inline', import: 'default',
});
function asset(path: string): string {
  const url = artwork['../../assets/backgrounds/' + path + '.webp'];
  if (!url) throw new Error('Missing bundled scene: ' + path);
  return url;
}

export type MenuArtworkId = 'transfers' | 'scouting' | 'players' | 'lineup' | 'tactics' | 'training' | 'finance' | 'academy' | 'settings' | 'tunnel';
const menuScenes: Record<MenuArtworkId, string> = {
  transfers: 'transfers', scouting: 'scouting', players: 'players', lineup: 'tactics',
  tactics: 'tactics', training: 'training', finance: 'finance', academy: 'academy',
  settings: 'settings', tunnel: 'tunnel',
};
export function menuArtwork(id: MenuArtworkId): string {
  return asset('menus/' + menuScenes[id]);
}
type StadiumClub = Pick<Club, 'stadiumLevel'> & Partial<Pick<Club,'id'|'stadiumVisual'>>;

/** Stable artwork per club and completed stadium level. A deposit never changes the picture. */
export function stadiumArtwork(club: StadiumClub) {
  const {level,modelId,pitchId}=stadiumVisualRecipe(club.stadiumLevel,club.id,club.stadiumVisual);
  const model=catalog.modelArtwork[modelId as keyof typeof catalog.modelArtwork];
  const pitch=catalog.pitches.find(entry=>entry.id===pitchId)!;
  return {
    url: asset(model.path.replace(/\.webp$/, '')),
    level, capacity: CLUB_OPEX_CONFIG[level].capacity, modelId,
    pitchId: pitch.id, pitchUrl: asset(pitch.path.replace(/\.webp$/, '')),
  };
}
