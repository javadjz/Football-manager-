import { afterEach, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { getLocale, dir, t } from '@/i18n';
import { SettingsScreen } from '@/ui/screens/SettingsScreen';
import { WelcomeScreen } from '@/ui/screens/WelcomeScreen';
import { AppShell } from '@/ui/AppShell';

afterEach(() => vi.unstubAllGlobals());

it('uses English and left-to-right layout with no language switch', () => {
  expect(getLocale()).toBe('en');
  expect(dir()).toBe('ltr');
  expect(t('dashboard.welcome', { manager: 'Alex' })).toBe('Welcome, Alex');
  const html = renderToStaticMarkup(<AppShell renderScreen={() => <><WelcomeScreen/><SettingsScreen/></>}/>);
  expect(html).toContain('dir="ltr"');
  expect(html).toContain('New career');
  expect(html).toContain('Export Debug Bundle');
  expect(html).not.toContain('Language');
  expect(html).not.toMatch(/\p{Script=Arabic}/u);
});

it('ignores legacy Persian preference while retaining audio and haptics', async () => {
  vi.resetModules();
  const storage = {
    getItem: vi.fn(() => JSON.stringify({ locale: 'fa', audio: false, haptics: false, volume: 0.3 })),
    setItem: vi.fn((_key: string, _value: string) => {}),
  };
  vi.stubGlobal('localStorage', storage);
  const { getPreferences, updatePreferences } = await import('@/ui/preferences');
  expect(getPreferences()).toEqual({ audio: false, haptics: false, volume: 0.3 });
  updatePreferences({ volume: 0.5 });
  expect(JSON.parse(storage.setItem.mock.calls[0]![1])).toEqual({ audio: false, haptics: false, volume: 0.5 });
});
