import { CLUB_OPEX_CONFIG } from '@/engine/config/opex';
import type { Club } from '@/engine/types/club';

// Vite emits these as separate files, bundled offline with dist. Never put URLs or
// binary content in WorldState, and never randomly select a stadium.
const artwork = import.meta.glob<string>('../../assets/backgrounds/**/*.webp', {
  eager: true, query: '?url', import: 'default',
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
export function stadiumArtwork(club: Pick<Club, 'stadiumLevel'>) {
  const level = club.stadiumLevel;
  return { url: asset('stadiums/level-' + String(level).padStart(2, '0')),
    level, capacity: CLUB_OPEX_CONFIG[level].capacity };
}
