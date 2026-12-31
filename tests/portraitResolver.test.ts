import { describe, expect, it } from 'vitest';
import { PortraitResolver } from '../src/game/portraits/portraitResolver';
import type { PortraitEntry, PortraitPlayer } from '../src/game/portraits/portraitResolver';
const colors={primary:'#15151a',secondary:'#8e8e96'};
const player=(id:string, extra:Partial<PortraitPlayer>={}):PortraitPlayer=>({id,age:19,generation:0,portrait:{portraitType:'fictional',regionBucket:'IRN_WEST_ASIA',isPortraitRevealed:true},...extra});
const entries:PortraitEntry[]=[
  {id:'a',mode:'fictional',path:'catalog/a.webp',regionBucket:'IRN_WEST_ASIA',ageBand:'youth_16_20',variantGroupId:'a'},
  {id:'old-a',mode:'fictional',path:'catalog/old-a.webp',regionBucket:'IRN_WEST_ASIA',ageBand:'adult_21_29',variantGroupId:'a'},
  {id:'b',mode:'fictional',path:'catalog/b.webp',regionBucket:'IRN_WEST_ASIA',ageBand:'youth_16_20'},
  {id:'real',mode:'real',path:'real/r.webp',playerId:'r'}
];
describe('approved portrait resolution',()=>{
 it('assigns unique deterministic identities in a scope, regardless of order',()=>{
  const r=new PortraitResolver(entries,p=>p);
  const a=player('1'),b=player('2');
  const first=r.resolveRoster([a,b],'club',colors),second=r.resolveRoster([b,a],'club',colors);
  expect(first.get(a.id)).toEqual(second.get(a.id));
  expect(first.get(a.id)?.id).not.toBe(first.get(b.id)?.id);
 });
 it('hides unrevealed faces and falls back when files are absent',()=>{
  const p=player('x');p.portrait.isPortraitRevealed=false;
  expect(new PortraitResolver(entries,p=>p).resolveRoster([p],'nation',colors).get('x')?.id).toMatch(/^sil_0[1-3]$/);
  expect(new PortraitResolver(entries,()=>undefined).resolveRoster([player('y')],'club',colors).get('y')?.kind).toBe('silhouette');
 });
 it('uses paired age variants only, keeps regens fictional and bounds cache',()=>{
  const r=new PortraitResolver(entries,p=>p,1);
  const p=player('r',{age:25});p.portrait.portraitCatalogId='a';
  expect(r.resolveRoster([p],'club',colors).get('r')?.id).toBe('old-a');
  const regen=player('r',{generation:1});regen.portrait.portraitCatalogId='real';
  expect(r.resolveRoster([regen],'club',colors).get('r')?.kind).toBe('fictional');
  expect(r.cacheSize).toBe(1);
 });
});
