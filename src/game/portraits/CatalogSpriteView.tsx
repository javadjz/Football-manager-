import type { Sprite } from './catalogAtlas';

/** Render the indexed cell, not the entire atlas, at the container's aspect ratio. */
export function CatalogSpriteView({sprite,className=''}:{sprite:Sprite;className?:string}) {
  const classes='pointer-events-none absolute inset-0 h-full w-full '+className;
  if(!sprite.rect)return <img aria-hidden="true" alt="" src={sprite.url} loading="lazy" decoding="async" className={classes+' object-fill'}/>;
  const [x,y,w,h]=sprite.rect;
  return <div aria-hidden="true" className={classes} style={{
    backgroundImage:'url("'+sprite.url+'")',
    backgroundSize:(1280/w*100)+'% '+(512/h*100)+'%',
    backgroundPosition:(x/(1280-w)*100)+'% '+(y/(512-h)*100)+'%',
    backgroundRepeat:'no-repeat',
  }}/>;
}
