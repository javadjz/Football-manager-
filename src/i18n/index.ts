import en from './en.json';
import fa from './fa.json';

export type Locale = 'en' | 'fa';
export type Direction = 'ltr' | 'rtl';
export type TranslationKey = keyof typeof en;
export type TranslationParams = Readonly<Record<string, string | number>>;

const translations: Readonly<Record<Locale, Readonly<Record<TranslationKey, string>>>> = {
  en,
  fa,
};

let locale: Locale = 'en';

export function getLocale(): Locale {
  return locale;
}

export function setLocale(next: Locale): void {
  locale = next;
}

export function dir(forLocale: Locale = locale): Direction {
  return forLocale === 'fa' ? 'rtl' : 'ltr';
}

export function t(key: TranslationKey, params?: TranslationParams): string {
  const catalog = translations[locale];
  const message = Object.hasOwn(catalog, key) ? catalog[key] : key;

  if (!params) return message;

  return message.replace(/\{([A-Za-z_][A-Za-z0-9_]*)\}/g, (placeholder: string, name: string) => {
    const value = Object.hasOwn(params, name) ? params[name] : undefined;
    return value === undefined ? placeholder : String(value);
  });
}
