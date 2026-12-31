import {expect,it} from 'vitest';
import config from '../assets/portraits/catalog/specification.json';
import stadiums from '../assets/backgrounds/stadium_catalog.json';
import countries from '../assets/data/countries_50.json';
import type {Player,RegionBucket} from '@/engine/types';
import {installedCatalogIds,installedPortraitRecipe} from '@/game/portraits/catalogAtlas';
import {createVisualIdentity} from '@/engine/rules/visualCatalog';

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
