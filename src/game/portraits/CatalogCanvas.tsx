import {useEffect,useRef,useState} from 'react';
import {renderCatalogPortrait,type Sprite} from './catalogAtlas';

export function CatalogCanvas({sprites,transparent=false}:{sprites:readonly Sprite[];transparent?:boolean}) {
  const ref=useRef<HTMLCanvasElement>(null);
  const [ready,setReady]=useState(false);
  useEffect(()=>{
    let cancelled=false;
    const target=ref.current;
    if(!target)return;
    const start=()=>void renderCatalogPortrait(sprites).then(canvas=>{
      if(cancelled)return;
      const ctx=target.getContext('2d');
      if(!ctx)return;
      ctx.clearRect(0,0,192,220);ctx.drawImage(canvas,0,0);setReady(true);
    }).catch(()=>{});
    // Only visible roster portraits are composed; off-screen rows cost no canvas work.
    if(typeof IntersectionObserver==='undefined'){start();return ()=>{cancelled=true;};}
    const observer=new IntersectionObserver(entries=>{
      if(entries.some(entry=>entry.isIntersecting)){observer.disconnect();start();}
    },{rootMargin:'100px'});
    observer.observe(target);
    return ()=>{cancelled=true;observer.disconnect();};
  },[sprites]);
  return <canvas aria-hidden="true" ref={ref} width={192} height={220}
    className={'absolute inset-0 w-full h-full object-contain transition-opacity duration-300 '+(transparent?'':'bg-background ') +(ready?'opacity-100':'opacity-0')}/>;
}
