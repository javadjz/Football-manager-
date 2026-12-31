import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Capacitor } from '@capacitor/core';
import { ScreenOrientation } from '@capacitor/screen-orientation';
import { StatusBar, Style } from '@capacitor/status-bar';
import { App } from '@capacitor/app';
import { getLocale } from '@/i18n';
import { audioAdapter } from '@/audio/audioAdapter';
import type { AudioAdapter } from '@/engine/interfaces';
import { Button, Modal, Toast, dismissTopOverlay } from './components';
import { gameStore, useGameStore, type GameStore } from './hooks/useGameStore';
export const NAV_ITEMS = ['market', 'squad', 'home', 'training', 'club'] as const;
export type AppRoute = (typeof NAV_ITEMS)[number] | 'match';
const labels = {
  en: ['Transfers', 'Squad', 'Calendar', 'Training', 'Club'],
  fa: ['نقل و انتقالات', 'تیم', 'تقویم', 'تمرین', 'باشگاه'],
};
const icons = ['⇄','♟','▦','◎','◆'];
const routeTitle: Record<AppRoute,number> = {market:0,squad:1,home:2,training:3,club:4,match:2};
const portraitQuery = '(orientation: portrait) and (any-pointer: coarse)';

function isMobilePortrait(): boolean {
  return !Capacitor.isNativePlatform() && typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' && window.matchMedia(portraitQuery).matches;
}

async function enterLandscapeFullscreen(): Promise<void> {
  // Browser orientation locks generally require fullscreen initiated by a user gesture.
  try {
    if (!document.fullscreenElement) await document.documentElement.requestFullscreen?.();
  } catch { /* Physical rotation remains available. */ }
  try {
    const orientation = screen.orientation as (typeof screen.orientation & {
      lock?: (orientation: 'landscape') => Promise<void>;
    }) | undefined;
    await orientation?.lock?.('landscape');
  } catch { /* Some browsers never permit programmatic orientation locks. */ }
}

function LandscapeGate() {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (typeof dialog.showModal === 'function') dialog.showModal();
    else dialog.setAttribute('open', '');
    return () => {
      if (dialog.open && typeof dialog.close === 'function') dialog.close();
    };
  }, []);
  return (
    <dialog ref={ref} className="landscape-gate" aria-labelledby="landscape-title"
      onCancel={(event) => event.preventDefault()}>
      <div className="mx-auto flex min-h-full max-w-sm flex-col items-center justify-center gap-5 text-center">
        <span className="landscape-device" aria-hidden="true">↻</span>
        <h1 id="landscape-title" className="text-2xl font-bold text-gold-strong">Play in landscape</h1>
        <p className="text-base text-muted">Turn your phone sideways for the full football management experience.</p>
        <Button onClick={() => void enterLandscapeFullscreen()} className="w-full">
          Enter landscape fullscreen
        </Button>
        <p className="text-sm text-muted">If your browser cannot rotate automatically, enable auto-rotate and turn your device.</p>
      </div>
    </dialog>
  );
}

export interface AppShellProps {
  renderScreen: (route: AppRoute, navigate: (route: AppRoute) => void) => ReactNode;
  store?: GameStore;
  audio?: AudioAdapter;
  onPause?: () => void;
  onExit?: () => void | Promise<void>;
}
export function AppShell({ renderScreen, store = gameStore, audio = audioAdapter, onPause, onExit }: AppShellProps) {
  const { world, busy, navigationBlocked, error, actions } = useGameStore(store);
  const [route, setRoute] = useState<AppRoute>('home');
  const [exit, setExit] = useState(false);
  const [portrait, setPortrait] = useState(isMobilePortrait);
  useEffect(() => {
    if (Capacitor.isNativePlatform() || typeof window.matchMedia !== 'function') return;
    const query = window.matchMedia(portraitQuery);
    const update = () => setPortrait(query.matches);
    query.addEventListener?.('change', update);
    window.addEventListener('resize', update);
    update();
    return () => {
      query.removeEventListener?.('change', update);
      window.removeEventListener('resize', update);
    };
  }, []);
  const locale = getLocale();
  const blocked = navigationBlocked || world?.rolloverState.phase === 'in_progress';
  const navigate = (next: AppRoute) => {
    if (!blocked) setRoute(next);
  };
  const back = useRef(() => {});
  useEffect(() => {
    back.current = () => {
      if (blocked) return;
      if (dismissTopOverlay()) return;
      if (route !== 'home') setRoute('home');
      else setExit(true);
    };
  }, [blocked, route]);
  useEffect(() => {
    let cancelled = false;
    let remove: (() => Promise<void>) | undefined;
    if (Capacitor.getPlatform() === 'android') {
      const warn=(error:unknown)=>store.logger.push({utcMs:Date.now(),level:'warn',message:String(error)});
      void ScreenOrientation.lock({orientation:'landscape'}).catch(warn);
      void StatusBar.setStyle({style:Style.Dark}).catch(warn);
    }
    if (Capacitor.isNativePlatform())
      void App.addListener('backButton', () => back.current())
        .then((handle) => {
          if (cancelled) void handle.remove();
          else remove = () => handle.remove();
        })
        .catch((error) => store.logger.push({ utcMs: Date.now(), level: 'warn', message: String(error) }));
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !document.querySelector('dialog[open]')) {
        e.preventDefault();
        back.current();
      }
    };
    document.addEventListener('keydown', key);
    return () => {
      cancelled = true;
      void remove?.();
      document.removeEventListener('keydown', key);
    };
  }, [store]);
  useEffect(() => {
    const visibility = () => {
      if (document.hidden || portrait) {
        store.setPaused(true);
        audio?.pauseAll();
        onPause?.();
      } else store.setPaused(false);
    };
    document.addEventListener('visibilitychange', visibility);
    visibility();
    return () => document.removeEventListener('visibilitychange', visibility);
  }, [store, audio, onPause, portrait]);
  return (
    <>
    <div
      inert={portrait}
      aria-hidden={portrait || undefined}
      dir="ltr"
      className="club-shell min-h-dvh bg-background text-foreground pt-[var(--safe-area-inset-top)] ps-[var(--safe-area-inset-inline-start)] pe-[var(--safe-area-inset-inline-end)]"
    >
      {world && (() => {
        const club=world.clubs[world.playerClubId]!;
        return <header className="club-topbar sticky top-[var(--safe-area-inset-top)] z-20 flex min-h-14 items-center justify-between gap-3 px-3 py-1.5">
          <div className="flex min-w-0 flex-1 items-center gap-2"><span className="club-mark">{club.shortName}</span><div className="min-w-0"><strong className="block truncate text-sm">{club.name}</strong><span dir="ltr" className={'text-xs tabular-nums '+(club.cash<0?'text-critical':'text-info')}>€{club.cash.toFixed(2)}M</span></div></div>
          <div className="shrink-0 text-center"><h1 className="text-sm font-bold text-gold-strong">{route==='match'?(locale==='fa'?'مسابقات':'Match / Competition'):labels[locale][routeTitle[route]]}</h1>{locale==='fa'&&<p className="text-[10px] uppercase text-muted">{route==='match'?'MATCH':labels.en[routeTitle[route]]}</p>}</div>
          <div className="flex flex-1 justify-end text-xs text-muted" dir="ltr">S{world.calendar.season} · CW{world.calendar.currentCW}</div>
        </header>;
      })()}
      <main
        className="mx-auto max-w-[96rem] px-3 py-3 pb-[calc(4.5rem+var(--safe-area-inset-bottom))]"
        aria-busy={busy}
      >
        {renderScreen(route, navigate)}
      </main>
      {world && (
        <nav
          aria-label={locale === 'fa' ? 'ناوبری اصلی' : 'Main navigation'}
          className="club-nav fixed inset-x-0 bottom-0 z-30 border-t border-border pb-[var(--safe-area-inset-bottom)] ps-[var(--safe-area-inset-inline-start)] pe-[var(--safe-area-inset-inline-end)]"
        >
          <div className="mx-auto grid max-w-[96rem] grid-cols-5">
            {NAV_ITEMS.map((item, index) => (
              <Button
                key={item}
                variant="ghost"
                disabled={blocked}
                aria-current={route === item || (item==='home'&&route==='match') ? 'page' : undefined}
                onClick={() => navigate(item)}
                className={
                  'rounded-none border-t-2 border-x-0 border-b-0 px-1 text-xs leading-tight flex-col gap-0.5 ' +
                  (route === item || (item==='home'&&route==='match') ? 'border-t-gold text-gold' : 'border-t-transparent text-muted')
                }
              >
                <span aria-hidden="true" className="text-base leading-none">{icons[index]}</span><span>{labels[locale][index]}</span>{locale==='fa'&&<span className="hidden text-[9px] uppercase text-muted min-[600px]:block">{labels.en[index]}</span>}
              </Button>
            ))}
          </div>
        </nav>
      )}
      {error && (
        <div className="fixed inset-x-3 bottom-[calc(4rem+var(--safe-area-inset-bottom))] z-40 mx-auto max-w-xl">
          <Toast tone="critical" message={error} onDismiss={actions.clearError} durationMs={0} />
        </div>
      )}
      {blocked && (
        <div
          role="status"
          className="fixed inset-x-0 top-[var(--safe-area-inset-top)] z-40 border-b border-border bg-surface p-3 text-center text-sm"
        >
          {locale === 'fa'
            ? 'در حال انتقال فصل؛ لطفاً صبر کنید.'
            : 'Season transition in progress. Please wait.'}
          {!busy && store.getSnapshot().slot && (
            <Button
              variant="secondary"
              className="ms-2"
              onClick={() => {
                const s = store.getSnapshot().slot;
                if (s) void actions.openSlot(s).catch(() => {});
              }}
            >
              {locale === 'fa' ? 'تلاش مجدد' : 'Retry'}
            </Button>
          )}
        </div>
      )}
      <Modal
        open={exit && !blocked}
        onClose={() => setExit(false)}
        title={locale === 'fa' ? 'خروج از بازی؟' : 'Exit the game?'}
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setExit(false)}>
              {locale === 'fa' ? 'انصراف' : 'Cancel'}
            </Button>
            <Button
              onClick={() => {
                setExit(false);
                if (onExit) void onExit();
                else if (Capacitor.isNativePlatform()) void App.exitApp();
                else if (world) void actions.closeCareer().catch(() => {});
              }}
            >
              {locale === 'fa' ? 'خروج' : 'Exit'}
            </Button>
          </div>
        }
      >
        {locale === 'fa'
          ? 'تغییرات ثبت‌شده در اسلات ذخیره باقی می‌مانند.'
          : 'Saved changes remain in the career slot.'}
      </Modal>
    </div>
    {portrait && <LandscapeGate />}
    </>
  );
}
