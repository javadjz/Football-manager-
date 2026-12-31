import { useSyncExternalStore, useState } from 'react';
import { AUTO_TRIAGE_MODES, type AutoTriageMode } from '@/engine/types';
import type { AudioAdapter } from '@/engine/interfaces';
import { getLocale, setLocale } from '@/i18n';
import { getPreferences, subscribePreferences, updatePreferences } from '../preferences';
import { Button, Card, Toggle } from '../components';
import { gameStore, useGameStore, type GameStore } from '../hooks/useGameStore';
const departments=['analyst','fitness','medical','academy','scouting'] as const;
export function SettingsScreen({store=gameStore,audio}:{store?:GameStore;audio?:AudioAdapter}){
  const{world,busy,navigationBlocked,actions}=useGameStore(store),prefs=useSyncExternalStore(subscribePreferences,getPreferences,getPreferences),fa=getLocale()==='fa',[message,setMessage]=useState('');
  const club=world?.clubs[world.playerClubId],locked=busy||navigationBlocked;
  return <section className="space-y-3"><h1 className="text-xl font-semibold">{fa?'تنظیمات':'Settings'}</h1>
    <Card className="space-y-2"><h2>{fa?'زبان':'Language'}</h2><div className="grid grid-cols-2 gap-2">{(['en','fa'] as const).map(locale=><Button variant={prefs.locale===locale?'primary':'secondary'} key={locale} onClick={()=>{setLocale(locale);updatePreferences({locale});}}>{locale==='fa'?'فارسی':'English'}</Button>)}</div></Card>
    <Card className="space-y-2"><Toggle label={fa?'صدا':'Audio'} checked={prefs.audio} onChange={audioOn=>{updatePreferences({audio:audioOn});audio?.setVolume(audioOn?prefs.volume:0);if(!audioOn)audio?.pauseAll();}}/><label className="block text-sm">{fa?'حجم صدا':'Volume'} {Math.round(prefs.volume*100)}%<input className="block w-full min-h-11" type="range" min={0} max={1} step={0.05} value={prefs.volume} onChange={e=>{const volume=Number(e.target.value);updatePreferences({volume});audio?.setVolume(prefs.audio?volume:0);}}/></label><Toggle checked={prefs.haptics} label={fa?'لرزش':'Haptics'} onChange={haptics=>updatePreferences({haptics})}/></Card>
    {club&&<Card className="space-y-2"><h2>{fa?'هشدار کارکنان':'Staff alerts'}</h2>{departments.map(dept=><Toggle key={dept} label={dept} checked={club.staffSettings.adviceEnabled[dept]} disabled={locked} onChange={checked=>void actions.update('staff-alert',s=>{s.clubs[s.playerClubId]!.staffSettings.adviceEnabled[dept]=checked;return s;}).catch(()=>{})}/>)}<label className="block space-y-1"><span>{fa?'تصمیم پزشکی خودکار':'Auto triage'}</span><select className="min-h-11 w-full rounded border border-border bg-background" disabled={locked} value={club.staffSettings.autoTriageMode} onChange={e=>{const mode=e.target.value as AutoTriageMode;void actions.update('triage-mode',s=>{s.clubs[s.playerClubId]!.staffSettings.autoTriageMode=mode;return s;}).catch(()=>{});}}>{AUTO_TRIAGE_MODES.map(mode=><option key={mode}>{mode}</option>)}</select></label></Card>}
    <Button className="w-full" variant="secondary" disabled={!world||locked} onClick={()=>{void actions.shareDebug().then(()=>setMessage(fa?'گزارش آماده شد':'Debug bundle exported')).catch(e=>setMessage(String(e)));}}>{fa?'خروجی گزارش اشکال‌زدایی':'Export Debug Bundle'}</Button>{message&&<p role="status" className="text-sm text-muted">{message}</p>}
  </section>;
}
