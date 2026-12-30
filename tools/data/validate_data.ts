import { readFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { validateOptionFiles } from '../../src/data/dataLoader';
import { initializeWorld } from '../../src/engine/rules/worldInit';
import { calculateOVR } from '../../src/engine/math/ovr';
import { estimateAnnualWage } from '../../src/engine/math/valuation';
import { REGION_BUCKETS } from '../../src/engine/types/enums';
import type { Club, Player } from '../../src/engine/types';

const root = new URL('../../assets/data/', import.meta.url);
function read(name: string): unknown {
  return JSON.parse(readFileSync(new URL(name + '.json', root), 'utf8')) as unknown;
}
function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw Error(message);
}
function unique(ids: readonly string[], label: string) {
  assert(new Set(ids).size === ids.length, 'Duplicate ' + label);
}
function summarize(label: string, players: readonly Player[], clubs: number) {
  const count = players.length;
  const gk = players.filter((p) => p.primaryPosition === 'GK').length;
  return {
    group: label,
    clubs,
    players: count,
    GK: gk,
    'GK %': ((100 * gk) / count).toFixed(2),
    'mean OVR': (players.reduce((s, p) => s + calculateOVR(p.skills, p.primaryPosition), 0) / count).toFixed(
      2,
    ),
    'mean wage €M/yr': (players.reduce((s, p) => s + p.contract.wage, 0) / count).toFixed(3),
    'mean age': (players.reduce((s, p) => s + p.age, 0) / count).toFixed(1),
  };
}
export function validateData(leagueId?: string) {
  const manifest = read('schema_manifest') as {
    dataSeason: number;
    schemaVersion: number;
    expectedCounts: Record<string, number>;
  };
  const source = {
    ...manifest,
    leagues: read('leagues'),
    clubs: read('clubs'),
    players: read('players'),
    scoutPool: read('scoutPool'),
    scoutCountries: read('countries'),
    fixtures: existsSync(new URL('fixtures.json', root)) ? read('fixtures') : [],
  };
  const full = validateOptionFiles(source);
  const countries = new Map(full.scoutCountries.map((c) => [c.countryId, c.regionBucket]));
  assert(
    countries.size === 50 && new Set(countries.values()).size === REGION_BUCKETS.length,
    'Expected 50 countries covering all 12 regions',
  );
  for (const p of full.scoutPool)
    assert(countries.get(p.nationality) === p.portrait.regionBucket, 'Scout region mismatch: ' + p.id);
  let clubs: readonly Club[] = full.clubs,
    players: readonly Player[] = full.players;
  if (leagueId) {
    assert(
      full.leagues.some((l) => l.id === leagueId),
      'Unknown league: ' + leagueId,
    );
    clubs = clubs.filter((c) => c.leagueId === leagueId);
    const ids = new Set(clubs.map((c) => c.id));
    const slice = read('players_' + leagueId) as Player[];
    assert(Array.isArray(slice), 'Expected player array');
    for (const p of slice)
      assert(p.clubId !== null && ids.has(p.clubId), 'Slice contains player from another league: ' + p.id);
    // Validate the slice with the same schema and global ID checks as production data.
    players = validateOptionFiles({
      ...source,
      players: [...full.players.filter((p) => !ids.has(p.clubId ?? '')), ...slice],
    }).players.filter((p) => ids.has(p.clubId ?? ''));
  }
  unique(
    clubs.map((c) => c.id),
    'club IDs',
  );
  unique(
    players.map((p) => p.id),
    'player IDs',
  );
  const warnings: string[] = [];
  for (const p of [...players, ...(!leagueId ? full.scoutPool : [])]) {
    const ovr = calculateOVR(p.skills, p.primaryPosition),
      expected = estimateAnnualWage(ovr);
    const wage = p.contract.wage;
    assert(Number.isFinite(wage) && wage >= 0, 'Invalid wage: ' + p.id);
    if (wage < expected * 0.5 || wage > expected * 2)
      warnings.push(p.id + ' wage ' + wage.toFixed(3) + ' vs ' + expected.toFixed(3) + ' at OVR ' + ovr);
    if (ovr < (p.clubId ? 60 : 40) || ovr > 99 || p.potential < ovr)
      warnings.push(p.id + ' OVR/potential ' + ovr + '/' + p.potential);
    assert(REGION_BUCKETS.includes(p.portrait.regionBucket), 'Invalid region: ' + p.id);
    if (countries.has(p.nationality) && countries.get(p.nationality) !== p.portrait.regionBucket)
      warnings.push(p.id + ' country/region mismatch');
  }
  const clubRows = clubs.map((c) => {
    const roster = players.filter((p) => p.clubId === c.id);
    assert(roster.length >= 18 && roster.length <= 28, 'Invalid squad size: ' + c.id);
    assert(roster.filter((p) => p.primaryPosition === 'GK').length >= 3, 'Fewer than 3 GK: ' + c.id);
    if (roster.length !== c.squadIds.length || roster.some((p) => !c.squadIds.includes(p.id)))
      throw Error('Squad ID mismatch: ' + c.id);
    const row = summarize(c.id, roster, 1);
    if (Number(row['GK %']) < 12.5 || Number(row['GK %']) > 15)
      warnings.push(c.id + ' GK ratio ' + row['GK %'] + '%');
    return row;
  });
  const leagueRows = full.leagues
    .filter((l) => !leagueId || l.id === leagueId)
    .map((l) => {
      const ids = new Set(l.clubIds);
      return summarize(
        l.id,
        players.filter((p) => ids.has(p.clubId ?? '')),
        ids.size,
      );
    });
  if (!leagueId) {
    const world = initializeWorld(full, {
      saveVersion: 1,
      dataSeason: full.dataSeason,
      startYear: full.dataSeason,
      careerSeed: 61,
      playerClub: {
        id: 'validation-owner',
        name: 'Validation Club',
        shortName: 'VAL',
        colors: full.clubs[0]!.colors,
        leagueId: 'IRN_1',
      },
    });
    const academy = Object.values(world.clubs).reduce((s, c) => s + c.academyIds.length, 0);
    assert(
      academy === manifest.expectedCounts.academy &&
        Object.keys(world.players).length === manifest.expectedCounts.players,
      'Initialized world count mismatch',
    );
    assert(
      Object.values(world.clubs).reduce((s, c) => s + c.squadIds.length, 0) === manifest.expectedCounts.main,
      'Initialized main count mismatch',
    );
  }
  const total = summarize('TOTAL', players, clubs.length);
  assert(
    Number(total['GK %']) >= 12.5 && Number(total['GK %']) <= 15,
    'Unhealthy main GK ratio: ' + total['GK %'] + '%',
  );
  return { leagueRows, clubRows, total, warnings };
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    const args = process.argv.slice(2);
    assert(
      args.length === 0 || (args.length === 2 && args[0] === '--league'),
      'Usage: npx tsx tools/data/validate_data.ts [--league LEAGUE_ID]',
    );
    const report = validateData(args[1]);
    console.table(report.leagueRows);
    console.table(report.clubRows);
    console.table([report.total]);
    if (report.warnings.length)
      console.warn(
        report.warnings.length + ' health warnings (first 20):\n' + report.warnings.slice(0, 20).join('\n'),
      );
    console.log('PASS: structural validation. ' + report.warnings.length + ' health warnings.');
  } catch (error) {
    console.error('FAIL:', error instanceof Error ? error.message : error);
    process.exitCode = 1;
  }
}
