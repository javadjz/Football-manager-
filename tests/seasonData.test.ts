import { expect, it } from 'vitest';
import { loadOptionFiles } from '../src/data/dataLoader';
import { initializeWorld } from '../src/engine/rules/worldInit';
import { renderToStaticMarkup } from 'react-dom/server';
import { createElement } from 'react';
import { FictionalPortrait } from '../src/game/portraits/FictionalPortrait';

it('loads the offline 2026/27 squads and keeps the two Iranian guest clubs in France', async () => {
  const files = await loadOptionFiles(2026);
  const world = initializeWorld(files, {
    saveVersion: 1,
    startYear: 2026,
    dataSeason: 2026,
    careerSeed: 42,
    playerClub: {
      id: 'user',
      name: 'User',
      shortName: 'USR',
      colors: files.clubs[0]!.colors,
      leagueId: 'IRN_1',
    },
  });
  const leagues = world.competitions.leagues;
  expect(leagues.IRN_1!.clubIds).toHaveLength(16);
  expect(leagues.FRA_1!.clubIds).toHaveLength(20);
  expect(leagues.FRA_1!.clubIds.filter((id) => id.startsWith('IRN-')).sort()).toEqual(['IRN-MSB', 'IRN-NAS']);
  expect(Object.values(leagues).flatMap((l) => l.fixtures)).toHaveLength(2678);
  expect(Object.keys(world.players)).toHaveLength(6600);
  const ids = new Set(files.players.map((p) => p.id));
  for (const club of Object.values(world.clubs)) {
    expect(club.squadIds).toHaveLength(22);
    expect(club.squadIds.every((id) => ids.has(id))).toBe(true);
    expect(club.squadIds.filter((id) => world.players[id]!.primaryPosition === 'GK')).toHaveLength(3);
  }
  expect(files.players.every((p) => p.portrait.portraitType === 'fictional')).toBe(true);
  const draw = (player: (typeof files.players)[number]) =>
    renderToStaticMarkup(createElement(FictionalPortrait, { player, colors: files.clubs[0]!.colors }));
  expect(draw(files.players[0]!)).toBe(draw(files.players[0]!));
  // Until approved catalog artwork is present, all missing faces are anonymous.
  expect(draw(files.players[0]!)).toBe(draw(files.players[1]!));
  expect(draw(files.scoutPool[0]!)).toBe(draw(files.scoutPool[1]!));
}, 20000);
