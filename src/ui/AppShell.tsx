import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { Capacitor } from '@capacitor/core';
import { ScreenOrientation } from '@capacitor/screen-orientation';
import { StatusBar, Style } from '@capacitor/status-bar';
import { App } from '@capacitor/app';
import { dir, setLocale } from '@/i18n';
import { audioAdapter } from '@/audio/audioAdapter';
import type { AudioAdapter } from '@/engine/interfaces';
import { getPreferences, subscribePreferences } from './preferences';
import { Button, Modal, Toast, dismissTopOverlay } from './components';
import { gameStore, useGameStore, type GameStore } from './hooks/useGameStore';
export const NAV_ITEMS = ['home', 'squad', 'match', 'market', 'club'] as const;
export type AppRoute = (typeof NAV_ITEMS)[number];
const labels = {
  en: ['Home', 'Squad', 'Match / Comp', 'Market', 'Club'],
  fa: ['خانه', 'بازیکنان', 'مسابقات', 'بازار', 'باشگاه'],
};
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
  const prefs=useSyncExternalStore(subscribePreferences,getPreferences,getPreferences);
  const locale = prefs.locale;
  setLocale(locale);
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
      void ScreenOrientation.lock({orientation:'portrait'}).catch(warn);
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
      if (document.hidden) {
        store.setPaused(true);
        audio?.pauseAll();
        onPause?.();
      } else store.setPaused(false);
    };
    document.addEventListener('visibilitychange', visibility);
    visibility();
    return () => document.removeEventListener('visibilitychange', visibility);
  }, [store, audio, onPause]);
  return (
    <div
      dir={dir(locale)}
      className="min-h-dvh bg-background text-foreground pt-[var(--safe-area-inset-top)] ps-[var(--safe-area-inset-inline-start)] pe-[var(--safe-area-inset-inline-end)]"
    >
      <main
        className="mx-auto max-w-3xl px-3 py-4 pb-[calc(5rem+var(--safe-area-inset-bottom))]"
        aria-busy={busy}
      >
        {renderScreen(route, navigate)}
      </main>
      {world && (
        <nav
          aria-label={locale === 'fa' ? 'ناوبری اصلی' : 'Main navigation'}
          className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-background pb-[var(--safe-area-inset-bottom)] ps-[var(--safe-area-inset-inline-start)] pe-[var(--safe-area-inset-inline-end)]"
        >
          <div className="mx-auto grid max-w-3xl grid-cols-5">
            {NAV_ITEMS.map((item, index) => (
              <Button
                key={item}
                variant="ghost"
                disabled={blocked}
                aria-current={route === item ? 'page' : undefined}
                onClick={() => navigate(item)}
                className={
                  'rounded-none border-t-2 border-x-0 border-b-0 px-1 text-[11px] leading-tight ' +
                  (route === item ? 'border-t-foreground text-foreground' : 'border-t-transparent text-muted')
                }
              >
                {labels[locale][index]}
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
  );
}
