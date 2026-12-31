import { describe, expect, it } from 'vitest';
import clubs from '../assets/data/clubs.json';
import template from '../assets/data/leagues_and_clubs.json';
import reference from '../assets/data/stadium_capacities_2026.json';
import { CLUB_OPEX_CONFIG } from '../src/engine/config/opex';
import { getStadiumLevelForCapacity } from '../src/engine/math/opex';
import { loadOptionFiles } from '../src/data/dataLoader';
import { initializeWorld } from '../src/engine/rules/worldInit';

describe('2026/27 stadium capacities', () => {
  it('uses the nearest supported capacity and resolves ties upward', () => {
    const capacity = (n: number) => CLUB_OPEX_CONFIG[getStadiumLevelForCapacity(n)].capacity;
    expect(capacity(38_000)).toBe(40_000);
    expect(capacity(35_000)).toBe(40_000);
    expect(capacity(34_000)).toBe(30_000);
    expect(capacity(13_750)).toBe(15_000);
    expect(capacity(75_000)).toBe(80_000);
    expect(capacity(4_500)).toBe(12_500);
    expect(capacity(110_000)).toBe(100_000);
    expect(() => capacity(NaN)).toThrow(RangeError);
  });

  it('maps every active club exactly once and keeps the optional template aligned', () => {
    const byId = new Map(reference.clubs.map(row => [row.clubId, row]));
    expect(reference.clubs).toHaveLength(150);
    expect(byId.size).toBe(150);
    expect(new Set(clubs.map(c => c.id))).toEqual(new Set(byId.keys()));
    for (const club of clubs) {
      const row = byId.get(club.id)!;
      expect(row.stadiumName.length).toBeGreaterThan(0);
      expect(reference.sources[row.sourceKey as keyof typeof reference.sources]).toMatch(/^https:\/\//);
      expect(club.stadiumLevel).toBe(getStadiumLevelForCapacity(row.realCapacity));
    }
    for (const club of template.leagues.flatMap(l => l.clubs)) {
      expect(club.stadiumLevel).toBe(getStadiumLevelForCapacity(byId.get(club.id)!.realCapacity));
    }
    expect(byId.get('IRN-MSB')!.realCapacity).toBe(10_000);
    expect(byId.get('IRN-NAS')!.realCapacity).toBe(15_000);
  });

  it('inherits the selected replacement club stadium without a league-specific clamp', async () => {
    const files = await loadOptionFiles(2026);
    // Portugal has a weakest club with a level-1 ground, formerly forced to level 3.
    const leagueId = 'POR_1';
    const replaced = files.clubs.filter(c => c.leagueId === leagueId)
      .sort((a, b) => a.reputation - b.reputation || a.id.localeCompare(b.id))[0]!;
    expect(replaced.stadiumLevel).toBe(1);
    const world = initializeWorld(files, {
      saveVersion: 1, startYear: 2026, dataSeason: 2026, careerSeed: 42,
      playerClub: { id: 'user-stadium', name: 'User', shortName: 'USR', colors: replaced.colors, leagueId },
    });
    expect(world.clubs['user-stadium']!.stadiumLevel).toBe(replaced.stadiumLevel);
  }, 20_000);
});
