import {equipmentRecipe} from '@/engine/rules/visualCatalog';
import type {ClubColors,Player} from '@/engine/types';
import {getCatalogSprite, installedCatalogIds} from './catalogAtlas';
import {CatalogSpriteView} from './CatalogSpriteView';

/** A modular kit preview; equipment is selected from the same deterministic recipe as the portrait. */
export function CatalogEquipment({player,colors}:{player:Player;colors:ClubColors}) {
  if(!player.portrait.isPortraitRevealed || player.portrait.portraitType!=='fictional')return null;
  const kit=equipmentRecipe(player,colors,installedCatalogIds);
  const items=[['Shirt',kit.shirt],['Shorts',kit.shorts],['Socks',kit.socks],['Boots',kit.boots],['Collar',kit.collar],['Gloves',kit.gloves],['Gear',kit.gear]] as const;
  return <section className="space-y-2" aria-label="Player equipment">
    <h3 className="text-sm font-medium">Equipment</h3>
    <div className="grid grid-cols-4 gap-2 min-[650px]:grid-cols-7">
      {items.map(([label,id])=>{
        const sprite=id?getCatalogSprite(id):undefined;
        return sprite?<div key={label} className="min-w-0 rounded border border-border bg-panel-deep p-1 text-center">
          <div className="flex h-16 items-center justify-center"><div className="relative max-h-full max-w-full" style={{width:sprite.rect?Math.min(64,64*sprite.rect[2]/sprite.rect[3]):64,height:sprite.rect?Math.min(64,64*sprite.rect[3]/sprite.rect[2]):64}}><CatalogSpriteView sprite={sprite}/></div></div>
          <p className="text-xs text-muted">{label}</p>
        </div>:null;
      })}
    </div>
  </section>;
}
