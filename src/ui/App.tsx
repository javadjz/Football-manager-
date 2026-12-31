import { lazy, Suspense, useEffect, useSyncExternalStore, type ReactNode } from 'react';
import { AppShell, type AppRoute } from './AppShell';
import { useGameStore, gameStore, type GameStore } from './hooks/useGameStore';
import { getPreferences, subscribePreferences } from './preferences';
import { Button, Card } from './components';
import { ClubHub } from './components/ClubHub';
import { audioAdapter } from '@/audio/audioAdapter';

const Welcome=lazy(()=>import('./screens/WelcomeScreen').then(m=>({default:m.WelcomeScreen})));
const Dashboard=lazy(()=>import('./screens/DashboardScreen').then(m=>({default:m.DashboardScreen})));
const Squad=lazy(()=>import('./screens/SquadScreen').then(m=>({default:m.SquadScreen})));
const Lineup=lazy(()=>import('./screens/LineupScreen').then(m=>({default:m.LineupScreen})));
const Tactics=lazy(()=>import('./screens/TacticsScreen').then(m=>({default:m.TacticsScreen})));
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
export function App({store=gameStore}:{store?:GameStore}) {
  const {world,deferred}=useGameStore(store);
  const {locale}=useSyncExternalStore(subscribePreferences,getPreferences,getPreferences);
  const fa=locale==='fa';
  useEffect(()=>{document.documentElement.lang=locale;document.documentElement.dir=fa?'rtl':'ltr';},[locale,fa]);
  function screen(route:AppRoute,navigate:(route:AppRoute)=>void):ReactNode {
    if(!world)return <Welcome store={store}/>;
    const c=world.clubs[world.playerClubId]!;
    switch(route){
      case 'home':return <div className="space-y-3"><Dashboard store={store} navigate={navigate}/><Button variant="secondary" className="w-full" onClick={()=>navigate('match')}>{deferred?(fa?'مسابقه زنده':'Live match'):(fa?'جداول و مسابقات':'Competitions & fixtures')}</Button></div>;
      case 'squad':return <ClubHub key="squad" fa={fa} entries={[
        {id:'players',title:fa?'امور بازیکنان':'Player affairs',english:'Player affairs',description:fa?'قراردادها، روحیه، استقامت و وضعیت بازیکنان':'Contracts, morale, stamina and squad status',detail:c.squadIds.length+' / 28',motif:'♟',screen:<Squad store={store}/>},
        {id:'lineup',title:fa?'ترکیب و تاکتیک':'Lineup & tactics',english:'Lineup & tactics',description:fa?'چیدمان اصلی، نیمکت و تعویض بازیکنان':'Starting XI, bench and player swaps',detail:fa?'تنظیم ترکیب':'Manage lineup',motif:'▥',screen:<Lineup store={store}/>},
        {id:'tactics',title:fa?'دستورات تیمی':'Team instructions',english:'Team instructions',description:fa?'سبک، نقش‌ها و وظایف بازیکنان':'Styles, roles and set-piece takers',detail:fa?'تنظیم تاکتیک':'Configure tactics',motif:'↗',screen:<Tactics store={store}/>},
      ]}/>;
      case 'match':return deferred?<MatchLive store={store}/>:<Competitions store={store}/>;
      case 'market':return <ClubHub key="market" fa={fa} entries={[
        {id:'transfers',title:fa?'نقل و انتقالات':'Transfers',english:'Transfers',description:fa?'خرید، فروش، قرض و مذاکره':'Buy, sell, loan and negotiate',detail:fa?'ورود به بازار':'Enter market',motif:'⇄',screen:<Market store={store}/>},
        {id:'scouting',title:fa?'استعدادیابی':'Scouting',english:'Global scouting',description:fa?'کشف استعداد در ۵۰ کشور':'Discover prospects across 50 countries',detail:'€'+c.restrictedScoutingBudget.toFixed(2)+'M',motif:'◎',screen:<Scouting store={store}/>},
      ]}/>;
      case 'training':return <Tactics store={store} initialTab="training"/>;
      case 'club':return <ClubHub key="club" fa={fa} entries={[
        {id:'finance',title:fa?'مالی و امکانات':'Finances & facilities',english:'Finances & facilities',description:fa?'ورزشگاه، هزینه‌ها و کارکنان':'Stadium, expenses and staff',detail:'€'+c.cash.toFixed(2)+'M',motif:'◆',screen:<Finance store={store}/>},
        {id:'academy',title:fa?'آکادمی':'Academy',english:'Academy',description:fa?'رشد و ارتقای بازیکنان جوان':'Develop and promote youth',detail:String(c.academyIds.length),motif:'♟',screen:<Academy store={store}/>},
        {id:'settings',title:fa?'تنظیمات':'Settings',english:'Settings',description:fa?'زبان، صدا و گزارش اشکال‌زدایی':'Language, audio and debug export',detail:fa?'تنظیمات بازی':'Game settings',motif:'⚙',screen:<Settings store={store} audio={audioAdapter}/>},
      ]}/>;
    }
  }
  return <AppShell key={world?.careerSeed??'welcome'} store={store} audio={audioAdapter} renderScreen={(route,navigate)=><Suspense fallback={<Loading fa={fa}/>}>{screen(route,navigate)}</Suspense>}/>;
}
