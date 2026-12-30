import { it, expect } from 'vitest';
import { syntheticWorld } from './syntheticWorld';
import fixture from '../assets/data/fixtures/synthetic.players.json';
import { validateOptionFiles } from '../src/data/dataLoader';

const w = syntheticWorld();
const clubs = Object.values(w.clubs);
const leagues = Object.values(w.competitions.leagues).map(({ id, name, clubIds }) => ({ id, name, clubIds }));
const players = clubs.flatMap((c) => c.squadIds.map((id) => w.players[id]!));
const scoutPool = w.scoutPoolIds.map((id) => ({ ...w.players[id]!, originClubId: clubs[0]!.id }));
const input = {
  dataSeason: 2026,
  schemaVersion: 1,
  clubs,
  leagues,
  players,
  scoutCountries: Object.values(w.scoutCountries),
  scoutPool,
};
it('accepts a full option file and the synthetic player record', () => {
  const demo = fixture[0]!;
  const data = validateOptionFiles({ ...input, players: [demo, ...players.slice(1)] });
  expect(data.players[0]).toEqual(demo);
  expect(data.clubs).toHaveLength(150);
});
it('rejects season, count and membership errors', () => {
  expect(() => validateOptionFiles({ ...input, dataSeason: 2025 })).toThrow(/dataSeason/);
  expect(() => validateOptionFiles({ ...input, clubs: clubs.slice(1) })).toThrow(/clubs/);
  expect(() =>
    validateOptionFiles({ ...input, clubs: [{ ...clubs[0], leagueId: 'unknown' }, ...clubs.slice(1)] }),
  ).toThrow(/league membership/);
});
it('rejects invalid player fields and embedded media', () => {
  const p = players[0]!;
  for (const patch of [
    { originClubId: 'missing' },
    { skills: { ...p.skills, finishing: 100 } },
    { skills: { ...p.skills, shortPassing: 0 } },
    { weakFootStars: 6 },
    { portrait: { ...p.portrait, regionBucket: 'bad' } },
    { portrait: { ...p.portrait, portraitCatalogId: 'data:image/webp;base64,AAAA' } },
    { name: 'T2dnUwACAAAA' },
    { name: new Uint8Array(2) },
  ]) {
    expect(() =>
      validateOptionFiles({ ...input, players: [{ ...p, ...patch }, ...players.slice(1)] }),
    ).toThrow();
  }
});

it('generates deterministic academy and scout seeds with exact accounting', async () => {
  const { generateDay1Fictional } = await import('../tools/data/generate_day1_fictional');
  const { academy, scoutPool } = generateDay1Fictional();
  expect(generateDay1Fictional()).toEqual({ academy, scoutPool, seed: 2026 });
  expect(academy).toHaveLength(1650);
  expect(scoutPool).toHaveLength(1650);
  expect(scoutPool.filter((p) => p.primaryPosition === 'GK')).toHaveLength(225);
  expect(new Set(scoutPool.map((p) => p.nationality)).size).toBe(50);
  expect(
    scoutPool.every(
      (p) => p.age === 16 && p.portrait.portraitType === 'fictional' && !p.portrait.isPortraitRevealed,
    ),
  ).toBe(true);
  expect(3300 + academy.length + scoutPool.length).toBe(6600);
});
