import configuration from '../../../tools/portraits/buckets_config.json';
import { createRng, hashString } from '../../engine/rng';
import type { Player } from '../../engine/types';

type CatalogPlayer = Pick<Player,'id'|'nationality'|'portrait'>;
interface Group {
  readonly weight: number; readonly skin: readonly number[]; readonly hair: readonly number[];
  readonly eyes: readonly number[]; readonly minorDetails: readonly number[]; readonly countryIds?: readonly string[];
}
const cell = (prefix: string, index: number) =>
  prefix+'_'+String(Math.floor((index-1)/10)+1).padStart(2,'0')+'_'+String((index-1)%10+1).padStart(2,'0');

/** The owner's 5×2 sheets are indexed by sheet and cell; these are IDs, not generated images. */
export function catalogRecipe(player: CatalogPlayer): readonly string[] | undefined {
  const identity=player.portrait.portraitCatalogId;
  if(!player.portrait.isPortraitRevealed || !identity?.startsWith('catalog-v1:'))return undefined;
  const bucket=configuration.buckets.find(b=>b.id===player.portrait.regionBucket);
  if(!bucket)return undefined;
  const rng=createRng(hashString('owner-catalog-v1',identity));
  const groups=bucket.subgroups as readonly Group[];
  const countryGroups=groups.filter(g=>g.countryIds?.includes(player.nationality));
  const eligible=countryGroups.length?countryGroups:groups;
  let roll=rng.int(1,eligible.reduce((total,g)=>total+g.weight,0));
  const group=eligible.find(g=>(roll-=g.weight)<=0)!;
  // Youth hair and expression selection follows the owner's catalogue buckets.
  // Stable neutral kit cell from JERSEY_SS_03 (matte black/gold trim).
  const detail=rng.chance(0.12)?rng.pick(group.minorDetails.filter(n=>[0,1,23].includes(n)).concat(0)):0;
  return [
    cell('JERSEY_SS',24),
    cell('SKIN_BASE',rng.pick(group.skin)),
    cell('FACE_SHAPE',rng.int(1,40)),
    cell('EAR',rng.int(1,40)),
    cell('NOSE',rng.int(1,40)),
    cell('EXPR',rng.pick(group.eyes)),
    cell('MOUTH',rng.int(1,40)),
    ...(detail?[cell('BEARD',detail)]:[]),
    cell('HAIR',rng.pick(group.hair)),
  ];
}

const cells=import.meta.glob<string>('/assets/portraits/catalog/cells/*.png',{eager:true,query:'?url&no-inline',import:'default'});

/** Never substitute invented artwork. Only complete, owner-supplied aligned layer sets render. */
export function resolveCatalogLayers(player: CatalogPlayer): readonly string[] | undefined {
  const recipe=catalogRecipe(player);
  if(!recipe)return undefined;
  const urls=recipe.map(id=>cells['/assets/portraits/catalog/cells/'+id+'.png']);
  return urls.every((url):url is string=>typeof url==='string')?urls:undefined;
}
