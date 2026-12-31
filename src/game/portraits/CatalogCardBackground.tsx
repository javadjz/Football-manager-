import type { Player } from '@/engine/types';
import {playerCardRecipe} from '@/engine/rules/visualCatalog';
import {getCatalogSprite} from './catalogAtlas';
import {CatalogSpriteView} from './CatalogSpriteView';

export function CatalogCardBackground({player}:{player:Player}){
  const sprite=getCatalogSprite(playerCardRecipe(player).background);
  return sprite?<CatalogSpriteView sprite={sprite}/>:null;
}
