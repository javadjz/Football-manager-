import { createVisualIdentity, equipmentRecipe, playerCardRecipe } from '../../engine/rules/visualCatalog';
import type { Player, ClubColors } from '../../engine/types';
import {getCatalogSprite} from './catalogAtlas';

type CatalogPlayer = Parameters<typeof createVisualIdentity>[0];
const cells=import.meta.glob<string>('/assets/portraits/catalog/cells/*.{png,webp}',{eager:true,query:'?url&no-inline',import:'default'});

const urlFor = (id: string) => cells['/assets/portraits/catalog/cells/'+id+'.webp'] ??
  cells['/assets/portraits/catalog/cells/'+id+'.png'];

/** IDs are chosen in the pure engine; browser code only resolves local sprite URLs. */
export function catalogRecipe(player: CatalogPlayer, colors: ClubColors={primary:'#15151a',secondary:'#8e8e96'}): readonly string[] | undefined {
  const face=createVisualIdentity(player);
  if (!face) return;
  const kit=equipmentRecipe(player,colors);
  return kit.shirt?[kit.shirt,...face.layers]:undefined;
}

/** No incomplete/blank face is ever shown; all mandatory layers must exist. */
export function resolveCatalogLayers(player: CatalogPlayer, colors?: ClubColors): readonly string[] | undefined {
  const recipe=catalogRecipe(player,colors);
  if(!recipe)return;
  const urls=recipe.map(urlFor);
  return urls.every((url):url is string=>typeof url==='string')?urls:undefined;
}

export function resolveCatalogFrame(player: Player) {
  const card=playerCardRecipe(player);
  return getCatalogSprite(card.frame)??getCatalogSprite(card.fallbackFrame);
}
