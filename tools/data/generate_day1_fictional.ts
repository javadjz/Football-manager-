import { writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import countries from '../../assets/data/countries_50.json';
import clubs from '../../assets/data/clubs.json';
import { createRng } from '../../src/engine/rng';
import { createFictionalPlayer } from '../../src/engine/rules/worldInit';
import { calculateOVR } from '../../src/engine/math/ovr';
import { POSITIONS, REGION_BUCKETS, type RegionBucket } from '../../src/engine/types/enums';
import type { Player } from '../../src/engine/types/player';

export function generateDay1Fictional(seed = 2026) {
  const rng = createRng(seed);
  if (countries.length !== 50 || new Set(countries.map((c) => c.countryId)).size !== 50)
    throw Error('Invalid country catalogue');
  const academy = Array.from({ length: 149 }, (_, npcRank) =>
    Array.from({ length: npcRank < 11 ? 12 : 11 }, (_, index) => ({
      id: 'academy-slot-' + npcRank + '-' + index,
      npcRank: npcRank + 1,
      position: index === 0 ? 'GK' : rng.fork('academy:' + npcRank + ':' + index).pick(POSITIONS.slice(1)),
      age: rng.fork('age:' + npcRank + ':' + index).int(16, 20),
    })),
  ).flat();
  const scoutPool: Player[] = countries.flatMap((c, countryIndex) => {
    if (
      !REGION_BUCKETS.includes(c.regionBucket as RegionBucket) ||
      !c.firstNames.length ||
      !c.lastNames.length
    )
      throw Error('Invalid country ' + c.countryId);
    return Array.from({ length: 33 }, (_, i) => {
      const id = 'y-' + c.countryId + '-' + i,
        stream = rng.fork(id),
        keepers = countryIndex < 25 ? 5 : 4;
      const origin = stream.pick(clubs);
      const p = createFictionalPlayer(
        {
          id,
          clubId: origin.id,
          nationality: c.countryId,
          regionBucket: c.regionBucket as RegionBucket,
          position: i < keepers ? 'GK' : stream.pick(POSITIONS.slice(1)),
          age: 16,
          rating: stream.int(46, 68),
          startYear: 2026,
        },
        stream,
      );
      p.name = stream.pick(c.firstNames) + ' ' + stream.pick(c.lastNames);
      p.potential = Math.min(96, calculateOVR(p.skills, p.primaryPosition) + stream.int(8, 28));
      p.clubId = null;
      p.portrait = {
        portraitType: 'fictional',
        regionBucket: c.regionBucket as RegionBucket,
        isPortraitRevealed: false,
      };
      return p;
    });
  });
  return { academy, scoutPool, seed };
}
if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  const { academy, scoutPool } = generateDay1Fictional();
  const write = (name: string, rows: readonly unknown[]) =>
    writeFileSync(
      new URL('../../assets/data/' + name + '.json', import.meta.url),
      '[\n' + rows.map((x) => JSON.stringify(x)).join(',\n') + '\n]\n',
    );
  write('academy_seed', academy);
  write('scout_pool', scoutPool);
  write('scoutPool', scoutPool);
  console.log(
    'Generated ' + academy.length + ' academy slots and ' + scoutPool.length + ' scouts deterministically.',
  );
}
