import manifest from '../../assets/data/schema_manifest.json';
import clubs from '../../assets/data/clubs.json';
import players from '../../assets/data/players.json';
import leagues from '../../assets/data/leagues.json';
import countries from '../../assets/data/countries.json';
import pool from '../../assets/data/scoutPool.json';
import { validateOptionFiles } from '../../src/data/dataLoader';
import { initializeWorld } from '../../src/engine/rules/worldInit';
import type { LeagueId } from '../../src/engine/types';

const files = validateOptionFiles({
  ...manifest,
  clubs,
  players,
  leagues,
  scoutCountries: countries,
  scoutPool: pool,
});
export function createScenarioWorld(seed: number, leagueId: LeagueId = 'IRN_1') {
  return initializeWorld(files, {
    saveVersion: 1,
    dataSeason: manifest.dataSeason,
    startYear: manifest.dataSeason,
    careerSeed: seed,
    playerClub: {
      id: 'harness-owner',
      name: 'Harness Owner',
      shortName: 'SIM',
      leagueId,
      colors: { primary: '#15151A', secondary: '#F5F5F7' },
    },
  });
}
