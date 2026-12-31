import Ajv, { type ValidateFunction } from 'ajv';
import manifest from '../../assets/data/schema_manifest.json';
import clubsSchema from '../../assets/data/schemas/clubs.schema.json';
import playersSchema from '../../assets/data/schemas/players.schema.json';
import countriesSchema from '../../assets/data/schemas/countries.schema.json';
import leaguesSchema from '../../assets/data/schemas/leagues.schema.json';
import fixturesSchema from '../../assets/data/schemas/fixtures.schema.json';
import { LEAGUE_CONFIG } from '../engine/config/competitions';
import type { Club, League, Player, ScoutCountryState, MatchFixture } from '../engine/types';
import type { LoadedOptionFiles } from '../engine/rules/worldInit';

type LeagueEntry = Pick<League, 'id' | 'name' | 'clubIds'>;
export interface OptionFiles extends LoadedOptionFiles {
  dataSeason: number;
  leagues: LeagueEntry[];
  fixtures: MatchFixture[];
}
const ajv = new Ajv({ strict: true });
const checks = {
  clubs: ajv.compile<Club[]>(clubsSchema),
  leagues: ajv.compile<LeagueEntry[]>(leaguesSchema),
  players: ajv.compile<Player[]>(playersSchema),
  scoutCountries: ajv.compile<ScoutCountryState[]>(countriesSchema),
  fixtures: ajv.compile<MatchFixture[]>(fixturesSchema),
};
function read<T>(check: ValidateFunction<T>, value: unknown, key: string): T {
  if (!check(value)) throw Error(ajv.errorsText(check.errors, { dataVar: key }));
  return value;
}
function checkMedia(value: unknown, path: string) {
  if (typeof value === 'string') {
    const compact = value.replace(/\s/g, '');
    if (
      /[\x00-\x08\x0b\x0c\x0e-\x1f]|^(?:data:|blob:|RIFF.{4}WEBP|OggS|UklGR|T2dnUw|iVBORw0KGgo|\/9j\/)|;base64,|\.(?:webp|ogg)(?:$|[?#])/i.test(
        compact,
      ) ||
      /^[\w+/-]{64,}={0,2}$/.test(compact) ||
      /^[A-Za-z0-9+/]{2,}={1,2}$/.test(compact)
    )
      throw Error('Embedded media at ' + path);
  } else if (value && typeof value === 'object') {
    if (
      !Array.isArray(value) &&
      Object.getPrototypeOf(value) !== Object.prototype &&
      Object.getPrototypeOf(value) !== null
    )
      throw Error('Non-JSON object at ' + path);
    for (const [key, item] of Object.entries(value)) {
      if (/base64|^(?:binary|__proto__)$/i.test(key)) throw Error('Invalid field at ' + path + '.' + key);
      checkMedia(item, path + '.' + key);
    }
  }
}
function unique(ids: string[], label: string) {
  const set = new Set(ids);
  if (set.size !== ids.length || ids.some((id) => !id.trim() || Object.hasOwn(Object.prototype, id)))
    throw Error('Duplicate or invalid ' + label);
  return set;
}
export function validateOptionFiles(input: unknown, expectedSeason = manifest.dataSeason): OptionFiles {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw Error('Expected Option File object');
  const raw = input as Record<string, unknown>;
  if (
    !Number.isSafeInteger(expectedSeason) ||
    expectedSeason !== manifest.dataSeason ||
    raw.dataSeason !== expectedSeason ||
    raw.schemaVersion !== 1 ||
    manifest.schemaVersion !== 1
  )
    throw Error('Unsupported dataSeason or schemaVersion');
  checkMedia(raw, 'option');
  const clubs = read(checks.clubs, raw.clubs, 'clubs');
  const leagues = read(checks.leagues, raw.leagues, 'leagues');
  const clubIds = unique(
    clubs.map((c) => c.id),
    'club id',
  );
  for (const { id, clubCount } of LEAGUE_CONFIG) {
    const league = leagues.find((l) => l.id === id);
    const members = clubs.filter((c) => c.leagueId === id);
    if (
      !league ||
      members.length !== clubCount ||
      league.clubIds.length !== clubCount ||
      members.some((c) => !league.clubIds.includes(c.id))
    )
      throw Error('Invalid league membership for ' + id);
  }
  const players = read(checks.players, raw.players, 'players');
  const scoutPool = read(checks.players, raw.scoutPool, 'scoutPool');
  const scoutCountries = read(checks.scoutCountries, raw.scoutCountries, 'scoutCountries');
  const countries = unique(
    scoutCountries.map((c) => c.countryId),
    'country id',
  );
  if (
    players.length !== manifest.expectedCounts.main ||
    scoutPool.length !== manifest.expectedCounts.scoutPool
  )
    throw Error('Invalid main or scoutPool count');
  const all = [...players, ...scoutPool];
  unique(
    all.map((p) => p.id),
    'player id',
  );
  for (const p of all) {
    if (!clubIds.has(p.originClubId)) throw Error('Orphan originClubId for ' + p.id);
    const loan = p.contract.loan;
    if (
      (p.clubId !== null && !clubIds.has(p.clubId)) ||
      (loan && (!clubIds.has(loan.fromClubId) || !clubIds.has(loan.toClubId)))
    )
      throw Error('Invalid club reference for ' + p.id);
  }
  if (players.some((p) => !p.clubId)) throw Error('Missing main squad club');
  if (
    scoutPool.some(
      (p) =>
        !countries.has(p.nationality) ||
        p.age !== 16 ||
        p.portrait.portraitType !== 'fictional' ||
        p.portrait.isPortraitRevealed,
    ) ||
    new Set(scoutPool.map((p) => p.nationality)).size !== countries.size
  )
    throw Error('Invalid scout pool');
  const fixtures = read(checks.fixtures, raw.fixtures === undefined ? [] : raw.fixtures, 'fixtures');
  unique(
    fixtures.map((f) => f.id),
    'fixture id',
  );
  for (const f of fixtures)
    if (f.homeClubId === f.awayClubId || !clubIds.has(f.homeClubId) || !clubIds.has(f.awayClubId))
      throw Error('Invalid fixture ' + f.id);
  return { dataSeason: expectedSeason, clubs, leagues, players, scoutCountries, scoutPool, fixtures };
}

/** Only top-level data files are bundled. Test fixtures live in a separate subdirectory. */
export async function loadOptionFiles(expectedSeason = manifest.dataSeason): Promise<OptionFiles> {
  // Vitest runs without a browser WebView; production uses emitted raw JSON URLs.
  const testSources = import.meta.env.MODE === 'test' ? import.meta.glob(
    ['../../assets/data/leagues.json','../../assets/data/clubs.json','../../assets/data/players.json',
      '../../assets/data/countries.json','../../assets/data/scoutPool.json','../../assets/data/fixtures.json'],
    { import: 'default' },
  ) : {};
  const urls = import.meta.glob<string>(
    ['../../assets/data/leagues.json','../../assets/data/clubs.json','../../assets/data/players.json',
      '../../assets/data/countries.json','../../assets/data/scoutPool.json','../../assets/data/fixtures.json'],
    { query: '?url&no-inline', import: 'default', eager: true },
  );
  const raw: Record<string, unknown> = { ...manifest };
  for (const name of ['leagues', 'clubs', 'players', 'countries', 'scoutPool', 'fixtures']) {
    const key = '../../assets/data/' + name + '.json';
    const load = testSources[key], url = urls[key];
    if (!load && !url) {
      if (name === 'fixtures') continue;
      throw Error('Missing bundled Option File assets/data/' + name + '.json');
    }
    if (load) raw[name === 'countries' ? 'scoutCountries' : name] = await load();
    else {
      const response = await fetch(url!);
      if (!response.ok) throw Error('Cannot read bundled Option File '+name+': '+response.status);
      raw[name === 'countries' ? 'scoutCountries' : name] = await response.json();
    }
  }
  return validateOptionFiles(raw, expectedSeason);
}
