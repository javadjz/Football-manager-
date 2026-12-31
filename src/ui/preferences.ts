export interface UserPreferences { audio: boolean; haptics: boolean; volume: number }
const key='football-manager:preferences';
const defaults:UserPreferences={audio:true,haptics:true,volume:0.7};
let cached:UserPreferences|undefined;
const listeners=new Set<()=>void>();
export function getPreferences():UserPreferences{
  if(cached)return cached;
  try {const value=JSON.parse(localStorage.getItem(key)??'{}');cached={audio:typeof value.audio==='boolean'?value.audio:true,haptics:typeof value.haptics==='boolean'?value.haptics:true,volume:typeof value.volume==='number'&&Number.isFinite(value.volume)?Math.max(0,Math.min(1,value.volume)):0.7};}
  catch{cached={...defaults};}return cached;
}
export function updatePreferences(patch:Partial<UserPreferences>){const current=getPreferences();cached={audio:patch.audio??current.audio,haptics:patch.haptics??current.haptics,volume:patch.volume??current.volume};try{localStorage.setItem(key,JSON.stringify(cached));}catch{/* storage unavailable */}for(const fn of listeners)fn();}
export function subscribePreferences(fn:()=>void){listeners.add(fn);return()=>{listeners.delete(fn);};}
