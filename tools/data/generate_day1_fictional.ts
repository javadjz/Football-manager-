import { writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import countries from '../../assets/data/countries_50.json';
import { createRng } from '../../src/engine/rng';
import { POSITIONS } from '../../src/engine/types/enums';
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
  return { academy, scoutPool: [] as Player[], seed };
}
if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  const { academy } = generateDay1Fictional();
  const write = (name: string, rows: readonly unknown[]) =>
    writeFileSync(
      new URL('../../assets/data/' + name + '.json', import.meta.url),
      '[\n' + rows.map((x) => JSON.stringify(x)).join(',\n') + '\n]\n',
    );
  write('academy_seed', academy);

  console.log(
    'Generated ' + academy.length + ' academy slots. Scouts are generated during missions.',
  );
}
