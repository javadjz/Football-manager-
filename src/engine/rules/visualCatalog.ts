import configuration from '../../../tools/portraits/buckets_config.json';
import stadiumCatalog from '../../../assets/backgrounds/stadium_catalog.json';
import { createRng, hashString } from '../rng';
import type { ClubColors, Player, StadiumLevel } from '../types';
import { calculateOVR } from '../math/ovr';

type CatalogPlayer = Pick<Player,'id'|'nationality'|'portrait'|'generation'|'age'|'primaryPosition'>;
interface Group {
  readonly weight: number; readonly skin: readonly number[]; readonly hair: readonly number[];
  readonly eyes: readonly number[]; readonly minorDetails: readonly number[]; readonly countryIds?: readonly string[];
}
export const catalogCellId = (prefix: string, index: number): string => {
  if (!Number.isInteger(index) || index < 1 || index > 40) throw new RangeError('Catalog cell');
  return prefix+'_'+String(Math.floor((index-1)/10)+1).padStart(2,'0')+'_'+String((index-1)%10+1).padStart(2,'0');
};
export interface VisualIdentity {
  /** Immutable facial identity. Kit and card are resolved separately. */
  readonly layers: readonly string[];
  readonly identity: string;
}
const isGenerated = (p: CatalogPlayer) => p.portrait.portraitCatalogId?.startsWith('catalog-v1:') ||
  p.generation > 0 || /^(academy|squad|regen|talent|emergency|scout)[:_-]/.test(p.id);

/** No browser, image data, mutable RNG or changes to match simulation. */
export function createVisualIdentity(player: CatalogPlayer): VisualIdentity | undefined {
  if (!player.portrait.isPortraitRevealed || player.portrait.portraitType !== 'fictional' || !isGenerated(player)) return;
  const bucket=configuration.buckets.find(b=>b.id===player.portrait.regionBucket);
  if (!bucket) return;
  const identity=player.portrait.portraitCatalogId??'catalog-v1:'+player.id;
  const rng=createRng(hashString('owner-catalog-v1',identity));
  const groups=bucket.subgroups as readonly Group[];
  const countryGroups=groups.filter(g=>g.countryIds?.includes(player.nationality));
  const eligible=countryGroups.length?countryGroups:groups;
  let roll=rng.int(1,eligible.reduce((total,g)=>total+g.weight,0));
  const group=eligible.find(g=>(roll-=g.weight)<=0)!;
  // Age and transfers cannot change identity; later age variants need an explicit asset.
  const detail=rng.chance(0.12)?rng.pick(group.minorDetails.filter(n=>[0,1,23].includes(n)).concat(0)):0;
  const layers=[
    catalogCellId('SKIN_BASE',rng.pick(group.skin)),
    catalogCellId('FACE_SHAPE',rng.int(1,40)),
    catalogCellId('EAR',rng.int(1,40)),
    catalogCellId('NOSE',rng.int(1,40)),
    catalogCellId('EXPR',rng.pick(group.eyes)),
    catalogCellId('MOUTH',rng.int(1,40)),
    ...(detail?[catalogCellId('BEARD',detail)]:[]),
    catalogCellId('HAIR',rng.pick(group.hair)),
  ];
  return {identity,layers};
}

// Representative catalog jersey colors (the PDF specifies names/patterns, not exact hex).
const shortSleeveColors = ['#ffffff','#12223d','#b4162b','#168545','#ba2532','#1b365e','#233e66','#f0f0f0','#233d81','#be2431','#219eb5','#e77a24','#2856a7','#172a48','#202020','#777777','#204c38','#64407f','#e3bc25','#763844','#b32532','#f3efe3','#7ab7de','#151515','#762e42','#e6d02f','#198f8a','#de7274','#212121','#172645','#f3f3f3','#f5f5f5','#69b6a0','#233c69','#333333','#2357ae','#245437','#dbb52a','#dbc9a6','#a8a8aa'] as const;
function rgb(hex:string): number[] {
  const clean=hex.replace('#','');
  return /^[\da-f]{6}$/i.test(clean)?[0,2,4].map(i=>parseInt(clean.slice(i,i+2),16)):[21,21,26];
}
function colorDifference(a:string,b:string) {
  const x=rgb(a),y=rgb(b);
  return x.reduce((sum,v,i)=>sum+(v-y[i]!)**2,0);
}
export function equipmentRecipe(player: Pick<Player,'id'|'primaryPosition'>, colors: ClubColors) {
  const rng=createRng(hashString('owner-equipment-v1',player.id));
  const keeper=player.primaryPosition==='GK';
  const ranked=shortSleeveColors.map((c,i)=>({i:i+1,d:colorDifference(c,colors.primary)})).sort((a,b)=>a.d-b.d||a.i-b.i);
  const shirt=keeper?catalogCellId('JERSEY_LS',rng.pick([7,8,9,10,11,12,13,16,21,29,34,35])):catalogCellId('JERSEY_SS',ranked[0]!.i);
  return {shirt, shorts:catalogCellId('SHORTS',rng.int(1,40)), socks:catalogCellId('SOCKS',rng.int(1,40)),
    boots:catalogCellId('BOOTS',rng.int(1,40)), collar:catalogCellId('COLLAR',rng.int(1,40)),
    gloves:keeper?catalogCellId('GLOVES',rng.int(1,40)):undefined,
    gear:catalogCellId('GEAR',rng.int(1,40))};
}
export function playerCardRecipe(player: Pick<Player,'id'|'skills'|'primaryPosition'|'hasGoldenBootBoost'|'hasBallonDorBoost'>) {
  const ovr=calculateOVR(player.skills,player.primaryPosition);
  const tier=ovr>=80?5:ovr>=70?3:1;
  const frame=player.hasBallonDorBoost?13:player.hasGoldenBootBoost?11:tier;
  const background=ovr>=80?3:ovr>=70?2:1;
  return {frame:catalogCellId('CARD_FRAME',frame),fallbackFrame:catalogCellId('CARD_FRAME',tier),
    background:catalogCellId('CARD_BG',background),bust:catalogCellId('PLAYER_BUST',1+hashString('owner-pose',player.id)%40)};
}

/** Architecture and pitch choices are deterministic and independent of simulation RNG. */
export function stadiumVisualRecipe(level: StadiumLevel, clubId='') {
  const data=stadiumCatalog.levels.find(row=>row.level===level);
  if (!data) throw Error('Unknown stadium level');
  const models=data.illustratedIds.filter(id=>id!=='L8-10');
  if (!models.length) throw Error('No illustrated stadium for level '+level);
  return {
    level,
    modelId:models[clubId?hashString('stadium-model',clubId,level)%models.length:0]!,
    pitchId:stadiumCatalog.pitches[(clubId?hashString('stadium-pitch',clubId):0)%stadiumCatalog.pitches.length]!.id,
  };
}
