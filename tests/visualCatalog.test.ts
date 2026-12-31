import {expect,it} from 'vitest';
import config from '../assets/portraits/catalog/specification.json';
import stadiums from '../assets/backgrounds/stadium_catalog.json';
import countries from '../assets/data/countries_50.json';
import type {Player,RegionBucket} from '@/engine/types';
import {getCatalogSprite,installedCatalogIds,installedPortraitRecipe} from '@/game/portraits/catalogAtlas';
import {createVisualIdentity,equipmentRecipe} from '@/engine/rules/visualCatalog';

it('retains the exact six-PDF design inventory and only registers real installed assets',()=>{
  const cells=config.groups.flatMap(g=>g.sheets.flatMap(s=>s.cells));
  expect(cells).toHaveLength(880);
  expect(new Set(cells).size).toBe(880);
  expect(Object.keys(stadiums.modelSpecifications)).toHaveLength(110);
  expect(stadiums.pitches).toHaveLength(5);
  for(const id of installedCatalogIds)expect(cells).toContain(id);
});
it('composes a complete deterministic portrait from installed approved sprites for all 50 countries',()=>{
  for(const country of countries){
    const player:Pick<Player,'id'|'nationality'|'portrait'|'generation'|'age'|'primaryPosition'>={
      id:'talent:'+country.countryId,nationality:country.countryId,generation:0,age:16,primaryPosition:'ST',
      portrait:{portraitType:'fictional',regionBucket:country.regionBucket as RegionBucket,isPortraitRevealed:true},
    };
    const colors={primary:'#142b50',secondary:'#f5f5f7'};
    const recipe=installedPortraitRecipe(player,colors);
    expect(recipe, country.countryId).toBeDefined();
    expect(recipe?.length).toBeGreaterThanOrEqual(8);
    expect(installedPortraitRecipe({...player,age:30},colors)).toEqual(recipe);
    expect(recipe?.every(sprite=>installedCatalogIds.has(sprite.id))).toBe(true);
    expect(installedPortraitRecipe({...player,portrait:{...player.portrait,isPortraitRevealed:false}},colors)).toBeUndefined();
    expect(createVisualIdentity({...player,portrait:{...player.portrait,portraitType:'real'}},installedCatalogIds)).toBeUndefined();
  }
});

it('registers the six newly rendered owner sheets as all ten exact cell IDs',()=>{
  for(const sheetId of ['HAIR_02','EXPR_02','JERSEY_SS_02','FACE_SHAPE_02','NOSE_02','JERSEY_LS_02']){
    const sheet=config.groups.flatMap(group=>group.sheets).find(s=>s.id===sheetId)!;
    expect(sheet.cells).toHaveLength(10);
    for(const id of sheet.cells)expect(installedCatalogIds.has(id),id).toBe(true);
  }
  expect(installedCatalogIds.size).toBeGreaterThanOrEqual(200);
});

it('uses the new catalog hair and expressions in generated prospects without changing identity on aging',()=>{
  const seen=new Set<string>();
  for(const country of countries){
    for(let i=0;i<8;i++){
      const player:Pick<Player,'id'|'nationality'|'portrait'|'generation'|'age'|'primaryPosition'>={
        id:'talent:'+country.countryId+':'+i,nationality:country.countryId,generation:1,age:17,primaryPosition:'ST',
        portrait:{portraitType:'fictional',regionBucket:country.regionBucket as RegionBucket,isPortraitRevealed:true},
      };
      const colors={primary:'#219eb5',secondary:'#141414'};
      const recipe=installedPortraitRecipe(player,colors)!;
      expect(recipe[0]?.id).toBe('JERSEY_SS_02_01');
      expect(installedPortraitRecipe({...player,age:27},colors)).toEqual(recipe);
      for(const sprite of recipe)seen.add(sprite.id);
    }
  }
  expect([...seen].some(id=>id.startsWith('HAIR_02_'))).toBe(true);
  expect([...seen].some(id=>id.startsWith('EXPR_02_'))).toBe(true);
});

it('uses the second face and nose sheets and new goalkeeper-specific kit variants',()=>{
  const seen=new Set<string>();
  for(let i=0;i<100;i++){
    const player:Pick<Player,'id'|'nationality'|'portrait'|'generation'|'age'|'primaryPosition'>={
      id:'talent:GK:'+i,nationality:'IRN',generation:1,age:19,primaryPosition:'GK',
      portrait:{portraitType:'fictional',regionBucket:'IRN_WEST_ASIA',isPortraitRevealed:true},
    };
    const recipe=installedPortraitRecipe(player,{primary:'#142b50',secondary:'#f5f5f7'})!;
    expect(recipe[0]?.id.startsWith('JERSEY_LS_')).toBe(true);
    for(const sprite of recipe)seen.add(sprite.id);
  }
  for(const prefix of ['FACE_SHAPE_02_','NOSE_02_','JERSEY_LS_02_']){
    expect([...seen].some(id=>id.startsWith(prefix)),prefix).toBe(true);
  }
});


it('resolves all owner equipment recipes for both outfield and goalkeeper players',()=>{
  for(const primaryPosition of ['ST','GK'] as const){
    for(let i=0;i<80;i++){
      const recipe=equipmentRecipe({id:'gear:'+i,primaryPosition},{primary:'#168545',secondary:'#ffffff'},installedCatalogIds);
      for(const id of Object.values(recipe)){if(id)expect(getCatalogSprite(id),id).toBeDefined();}
      expect(!!recipe.gloves).toBe(primaryPosition==='GK');
    }
  }
});

it('has a real bundled sprite for every exact PDF catalog cell',()=>{
  const expected=config.groups.flatMap(g=>g.sheets.flatMap(s=>s.cells));
  expect(installedCatalogIds.size).toBe(880);
  for(const id of expected)expect(getCatalogSprite(id),id).toBeDefined();
});

it('renders a goalkeeper equipment preview with isolated atlas cells and hides unrevealed kits',async()=>{
  const {createElement}=await import('react');
  const {renderToStaticMarkup}=await import('react-dom/server');
  const {CatalogEquipment}=await import('@/game/portraits/CatalogEquipment');
  const player={id:'preview:gk',primaryPosition:'GK',portrait:{portraitType:'fictional',regionBucket:'IRN_WEST_ASIA',isPortraitRevealed:true}} as Player;
  const colors={primary:'#142b50',secondary:'#ffffff'};
  const html=renderToStaticMarkup(createElement(CatalogEquipment,{player,colors}));
  for(const name of ['Shirt','Shorts','Socks','Boots','Collar','Gloves','Gear'])expect(html).toContain(name);
  expect(html).toContain('background-position');
  expect(renderToStaticMarkup(createElement(CatalogEquipment,{player:{...player,portrait:{...player.portrait,isPortraitRevealed:false}},colors}))).toBe('');
});
