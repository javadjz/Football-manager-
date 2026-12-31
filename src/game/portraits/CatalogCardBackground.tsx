import type { Player } from '@/engine/types';
import {playerCardRecipe} from '@/engine/rules/visualCatalog';
import {getCatalogSprite} from './catalogAtlas';

export function CatalogCardBackground({player}:{player:Player}){
  const sprite=getCatalogSprite(playerCardRecipe(player).background);
  if(!sprite)return null;
  if(!sprite.rect)return <img aria-hidden="true" alt="" src={sprite.url} loading="lazy" className="absolute inset-0 w-full h-full object-fill"/>;
  const [x,y,w,h]=sprite.rect;
  return <div aria-hidden="true" className="absolute inset-0" style={{
    backgroundImage:'url("'+sprite.url+'")',
    backgroundSize:(1280/w*100)+'% '+(512/h*100)+'%',
    backgroundPosition:(x/(1280-w)*100)+'% '+(y/(512-h)*100)+'%',
    backgroundRepeat:'no-repeat',
  }}/>;
}
