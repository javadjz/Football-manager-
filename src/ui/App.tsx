import { lazy, Suspense, useState, useEffect, useSyncExternalStore, type ReactNode } from 'react';
import { AppShell, type AppRoute } from './AppShell';
import { useGameStore, gameStore, type GameStore } from './hooks/useGameStore';
import { getPreferences, subscribePreferences } from './preferences';
import { Button, Card } from './components';
import { audioAdapter } from '@/audio/audioAdapter';

const Welcome=lazy(()=>import('./screens/WelcomeScreen').then(m=>({default:m.WelcomeScreen})));
const Dashboard=lazy(()=>import('./screens/DashboardScreen').then(m=>({default:m.DashboardScreen})));
const Squad=lazy(()=>import('./screens/SquadScreen').then(m=>({default:m.SquadScreen})));
const MatchLive=lazy(()=>import('./screens/MatchLiveScreen').then(m=>({default:m.MatchLiveScreen})));
const Competitions=lazy(()=>import('./screens/CompetitionsScreen').then(m=>({default:m.CompetitionsScreen})));
const Market=lazy(()=>import('./screens/MarketScreen').then(m=>({default:m.MarketScreen})));
const Scouting=lazy(()=>import('./screens/ScoutingScreen').then(m=>({default:m.ScoutingScreen})));
const Academy=lazy(()=>import('./screens/AcademyScreen').then(m=>({default:m.AcademyScreen})));
const Finance=lazy(()=>import('./screens/FinanceStaffScreen').then(m=>({default:m.FinanceStaffScreen})));
const Settings=lazy(()=>import('./screens/SettingsScreen').then(m=>({default:m.SettingsScreen})));

function Loading({fa}:{fa:boolean}) {
  return <Card role="status" className="text-sm text-muted">{fa?'در حال بارگذاری…':'Loading…'}</Card>;
}
function Club({store,fa}:{store:GameStore;fa:boolean}) {
  const [section,setSection]=useState<'scouting'|'academy'|'finance'|'settings'>('finance');
  const sections=[['finance',fa?'مالی':'Finance'],['scouting',fa?'استعدادیابی':'Scouting'],['academy',fa?'آکادمی':'Academy'],['settings',fa?'تنظیمات':'Settings']] as const;
  return <div className="space-y-3">
    <nav className="grid grid-cols-2 gap-2">{sections.map(([key,label])=><Button key={key} variant={section===key?'primary':'secondary'} onClick={()=>setSection(key)}>{label}</Button>)}</nav>
    <Suspense fallback={<Loading fa={fa}/>}>
      {section==='scouting'?<Scouting store={store}/>:section==='academy'?<Academy store={store}/>:section==='settings'?<Settings store={store} audio={audioAdapter}/>:<Finance store={store}/>}
    </Suspense>
  </div>;
}
export function App({store=gameStore}:{store?:GameStore}) {
  const {world,deferred}=useGameStore(store);
  const {locale}=useSyncExternalStore(subscribePreferences,getPreferences,getPreferences);
  const fa=locale==='fa';
  useEffect(()=>{document.documentElement.lang=locale;document.documentElement.dir=fa?'rtl':'ltr';},[locale,fa]);
  function screen(route:AppRoute,navigate:(route:AppRoute)=>void):ReactNode {
    if(!world)return <Welcome store={store}/>;
    switch(route){
      case 'home':return <Dashboard store={store} navigate={navigate}/>;
      case 'squad':return <Squad store={store}/>;
      case 'match':return deferred?<MatchLive store={store}/>:<Competitions store={store}/>;
      case 'market':return <Market store={store}/>;
      case 'club':return <Club store={store} fa={fa}/>;
    }
  }
  return <AppShell key={world?.careerSeed??'welcome'} store={store} audio={audioAdapter} renderScreen={(route,navigate)=><Suspense fallback={<Loading fa={fa}/>}>{screen(route,navigate)}</Suspense>}/>;
}
