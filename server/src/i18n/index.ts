import { AsyncLocalStorage } from 'node:async_hooks';
import { pt, type Key, type Dict } from './locales/pt.ts';
import { en } from './locales/en.ts';
import { es } from './locales/es.ts';
import { tl } from './locales/tl.ts';
import { ceb } from './locales/ceb.ts';

export type { Key } from './locales/pt.ts';

/** Idiomas suportados (código BCP 47 usado no <html lang> e no cookie). Ordem = ordem no seletor. */
export const LOCALES = ['pt', 'en', 'es', 'tl', 'ceb'] as const;
export type Locale = (typeof LOCALES)[number];
export const DEFAULT_LOCALE: Locale = 'pt';
export const LOCALE_COOKIE = 'notara_lang';

/** Nome de cada idioma no próprio idioma (o usuário reconhece o seu mesmo sem entender a página). */
export const LOCALE_NAMES: Record<Locale, string> = {
  pt: 'Português', en: 'English', es: 'Español', tl: 'Tagalog', ceb: 'Bisaya',
};
const HTML_LANG: Record<Locale, string> = { pt: 'pt-BR', en: 'en', es: 'es', tl: 'tl', ceb: 'ceb' };

const DICTS: Record<Locale, Dict> = { pt, en, es, tl, ceb };

const store = new AsyncLocalStorage<{ locale: Locale }>();

export const isLocale = (v: unknown): v is Locale => typeof v === 'string' && (LOCALES as readonly string[]).includes(v);

/** Executa fn com o idioma da requisição (usado pelo middleware). */
export function runWithLocale<T>(locale: Locale, fn: () => T): T {
  return store.run({ locale }, fn);
}

export function currentLocale(): Locale {
  return store.getStore()?.locale ?? DEFAULT_LOCALE;
}
export const htmlLang = (l: Locale = currentLocale()): string => HTML_LANG[l];

function format(s: string, vars?: Record<string, string | number>): string {
  return vars ? s.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m)) : s;
}

/** Tradução no idioma da requisição. Chave desconhecida devolve o próprio texto (mensagens livres, ex. da API de ingestão). */
export function t(key: Key | string, vars?: Record<string, string | number>): string {
  return tIn(currentLocale(), key, vars);
}

export function tIn(locale: Locale, key: Key | string, vars?: Record<string, string | number>): string {
  const s = (DICTS[locale] as Record<string, string>)[key] ?? (pt as Record<string, string>)[key] ?? key;
  return format(s, vars);
}

/** Plural: o texto é "singular|plural"; n === 1 usa o singular. */
export function tn(key: Key, n: number): string {
  const [one, other] = t(key).split('|');
  return format(n === 1 ? one! : (other ?? one!), { n: n.toLocaleString(numberLocale()) });
}

const numberLocale = (): string => (currentLocale() === 'ceb' || currentLocale() === 'tl' ? 'en-PH' : HTML_LANG[currentLocale()]);

/** É uma chave de tradução conhecida? (para só exibir mensagens de erro vindas de query string se forem chaves). */
export const isKey = (k: unknown): k is Key => typeof k === 'string' && k in pt;

/** Idioma preferido a partir do Accept-Language (q-values respeitados). */
export function fromAcceptLanguage(header: string | undefined): Locale | null {
  if (!header) return null;
  const prefs = header.split(',').map((part) => {
    const [tag, ...params] = part.trim().toLowerCase().split(';');
    const q = params.map((p) => p.trim()).find((p) => p.startsWith('q='));
    return { tag: tag ?? '', q: q ? Number(q.slice(2)) || 0 : 1 };
  }).filter((p) => p.tag && p.q > 0).sort((a, b) => b.q - a.q);
  for (const { tag } of prefs) {
    const base = tag.split('-')[0]!;
    if (base === 'fil') return 'tl';
    if (isLocale(base)) return base;
  }
  return null;
}

/** Mensagens usadas pelo JavaScript do navegador (vão num atributo data-i18n). */
export function jsMessages(): Record<string, string> {
  const keys: Key[] = ['lyrics.loading', 'lyrics.unavailable', 'lyrics.noSynced', 'lyrics.loadError', 'lyrics.nothingToCopy',
    'lyrics.copied', 'lyrics.copyFailed', 'lyrics.copiedStatus', 'lyrics.copyManual', 'dev.copied', 'dev.copyFail'];
  return Object.fromEntries(keys.map((k) => [k, t(k)]));
}
