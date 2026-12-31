import { createVisualIdentity, equipmentRecipe } from '@/engine/rules/visualCatalog';
import type { ClubColors } from '@/engine/types';

type SpriteRect = readonly [number,number,number,number];
export interface Sprite {id:string;url:string;rect?:SpriteRect}
type AtlasIndex = {id:string;cells:Record<string,SpriteRect>};
const images=import.meta.glob<string>('/assets/portraits/catalog/atlases/*.webp',{eager:true,query:'?url&no-inline',import:'default'});
const indices=import.meta.glob<AtlasIndex>('/assets/portraits/catalog/atlases/*.json',{eager:true,import:'default'});
const singles=import.meta.glob<string>('/assets/portraits/catalog/cells/*.{webp,png}',{eager:true,query:'?url&no-inline',import:'default'});
const installed=new Map<string,Sprite>();
for(const [path,url] of Object.entries(singles)){
  const id=path.split('/').pop()!.replace(/\.(webp|png)$/,'');
  installed.set(id,{id,url});
}
for(const index of Object.values(indices)){
  const url=images['/assets/portraits/catalog/atlases/'+index.id+'.webp'];
  if(url)for(const [id,rect] of Object.entries(index.cells))installed.set(id,{id,url,rect});
}
export const installedCatalogIds: ReadonlySet<string> = new Set(installed.keys());
export const getCatalogSprite=(id:string)=>installed.get(id);
export function installedPortraitRecipe(player:Parameters<typeof createVisualIdentity>[0],colors:ClubColors): readonly Sprite[]|undefined {
  const identity=createVisualIdentity(player,installedCatalogIds);
  const kit=equipmentRecipe(player,colors,installedCatalogIds);
  if(!identity||!kit.shirt)return;
  const sprites=[kit.shirt,...identity.layers].map(getCatalogSprite);
  return sprites.every((s):s is Sprite=>!!s)?sprites:undefined;
}

const cache=new Map<string,Promise<HTMLImageElement>>();
function load(url:string) {
  const known=cache.get(url);
  if(known){cache.delete(url);cache.set(url,known);return known;}
  const pending=new Promise<HTMLImageElement>((resolve,reject)=>{
    const image=new Image();image.onload=()=>resolve(image);image.onerror=()=>reject(Error('Missing catalog atlas'));image.src=url;
  });
  cache.set(url,pending);pending.catch(()=>{if(cache.get(url)===pending)cache.delete(url);});
  while(cache.size>24)cache.delete(cache.keys().next().value!);
  return pending;
}
type Rgb=readonly [number,number,number];
const canvas2d=(w:number,h:number)=>{
  const canvas=document.createElement('canvas');canvas.width=w;canvas.height=h;
  const ctx=canvas.getContext('2d',{willReadFrequently:true});if(!ctx)throw Error('Canvas unavailable');return {canvas,ctx};
};
async function crop(sprite:Sprite){
  const image=await load(sprite.url);
  const [x,y,w,h]=sprite.rect??[0,0,image.naturalWidth,image.naturalHeight];
  const {canvas,ctx}=canvas2d(w,h);ctx.drawImage(image,x,y,w,h,0,0,w,h);
  if(sprite.rect)return canvas;
  // Legacy catalog cells have transparent framing, trim to actual sprite.
  const pixels=ctx.getImageData(0,0,w,h).data;
  let left=w,right=0,top=h,bottom=0;
  for(let y=0;y<h;y++)for(let x=0;x<w;x++)if(pixels[(y*w+x)*4+3]!>=160){
    left=Math.min(left,x);right=Math.max(right,x);top=Math.min(top,y);bottom=Math.max(bottom,y);
  }
  if(left>right)throw Error('Empty catalog cell');
  const cropped=canvas2d(right-left+1,bottom-top+1);
  cropped.ctx.drawImage(canvas,left,top,cropped.canvas.width,cropped.canvas.height,0,0,cropped.canvas.width,cropped.canvas.height);
  return cropped.canvas;
}
function meanSkin(source:HTMLCanvasElement):Rgb {
  const data=source.getContext('2d')!.getImageData(0,0,source.width,source.height).data;
  let r=0,g=0,b=0,n=0;
  for(let i=0;i<data.length;i+=4){
    if(data[i+3]!>220 && data[i]!>data[i+2]!+12 && data[i]!>40){r+=data[i]!;g+=data[i+1]!;b+=data[i+2]!;n++;}
  }
  return n?[r/n,g/n,b/n]:[170,122,98];
}
function tint(source:HTMLCanvasElement,skin:Rgb){
  const {canvas,ctx}=canvas2d(source.width,source.height);ctx.drawImage(source,0,0);
  const current=meanSkin(source),p=ctx.getImageData(0,0,canvas.width,canvas.height),d=p.data;
  for(let i=0;i<d.length;i+=4){
    if(d[i+3]===0||d[i]!<d[i+2]!+8||d[i]!<35)continue;
    for(let c=0;c<3;c++)d[i+c]=Math.max(0,Math.min(255,d[i+c]!*skin[c]!/Math.max(1,current[c]!)));
  }
  ctx.putImageData(p,0,0);return canvas;
}
function draw(ctx:CanvasRenderingContext2D,img:HTMLCanvasElement,x:number,y:number,w:number,h:number){
  ctx.drawImage(img,x,y,w,h);
}
/** Creates only an in-memory canvas; never a data URL, persisted image or network fetch. */
export async function renderCatalogPortrait(sprites:readonly Sprite[]):Promise<HTMLCanvasElement> {
  const layers=await Promise.all(sprites.map(async sprite=>[sprite.id.replace(/_\d{2}_\d{2}$/,''),await crop(sprite)] as const));
  const lookup=new Map(layers);
  const skin=lookup.get('SKIN_BASE')!,shape=lookup.get('FACE_SHAPE')!;
  const tone=meanSkin(skin);
  const {canvas,ctx}=canvas2d(192,220);
  const neckTop=Math.round(skin.height*.76);
  ctx.drawImage(skin,0,neckTop,skin.width,skin.height-neckTop,29,134,134,39);
  const shirt=lookup.get('JERSEY_SS')??lookup.get('JERSEY_LS')!;
  draw(ctx,shirt,6,155,180,180*shirt.height/shirt.width);
  const faceH=139,faceW=Math.max(83,Math.min(103,faceH*shape.width/shape.height));
  const left=(192-faceW)/2;
  const ear=tint(lookup.get('EAR')!,tone);
  draw(ctx,ear,left-12,79,faceW+24,40);
  draw(ctx,tint(shape,tone),left,14,faceW,faceH);
  const eye=tint(lookup.get('EXPR')!,tone);
  draw(ctx,eye,96-faceW*.40,65,faceW*.8,29);
  const nose=tint(lookup.get('NOSE')!,tone);
  draw(ctx,nose,96-faceW*.14,80,faceW*.28,42);
  const mouth=tint(lookup.get('MOUTH')!,tone);
  draw(ctx,mouth,96-faceW*.23,121,faceW*.46,18);
  const beard=lookup.get('BEARD');if(beard)draw(ctx,beard,left,109,faceW,44);
  const hair=lookup.get('HAIR')!;
  draw(ctx,hair,left-5,6,faceW+10,Math.min(72,(faceW+10)*hair.height/hair.width));
  return canvas;
}
