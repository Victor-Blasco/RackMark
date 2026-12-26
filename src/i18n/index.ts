import type { LanguageMode, NumericMeasureKey } from '../types';
import es from './locales/es.json';

export const LANG_STORAGE_KEY = 'rackmark_lang';

export type Locale = 'es' | 'en';
export type TranslationKey = keyof typeof es;
type Dict = Record<string, string>;

const ES_DICT: Dict = es;
let enDict: Dict | null = null;
let enLoadPromise: Promise<Dict> | null = null;
let activeLocale: Locale = 'es';

const MUSCLE_KEYS: Record<string, TranslationKey> = {
  Pecho: 'muscle.chest',
  Espalda: 'muscle.back',
  Hombros: 'muscle.shoulders',
  Bíceps: 'muscle.biceps',
  Tríceps: 'muscle.triceps',
  Cuádriceps: 'muscle.quads',
  Isquios: 'muscle.hamstrings',
  Glúteo: 'muscle.glutes',
  Aductores: 'muscle.adductors',
  Gemelos: 'muscle.calves',
  Abdomen: 'muscle.core',
};

const MEASURE_KEYS: Record<NumericMeasureKey, TranslationKey> = {
  weight: 'measure.weight',
  bf: 'measure.bf',
  muscle: 'measure.muscle',
  waist: 'measure.waist',
  torso: 'measure.torso',
  shoulders: 'measure.shoulders',
  glute: 'measure.glute',
  armL: 'measure.armL',
  armR: 'measure.armR',
  thighL: 'measure.thighL',
  thighR: 'measure.thighR',
  kneeL: 'measure.kneeL',
  kneeR: 'measure.kneeR',
  calfL: 'measure.calfL',
  calfR: 'measure.calfR',
};

const COLOR_KEYS: Record<string, TranslationKey> = {
  '#A855F7': 'color.purple',
  '#3B82F6': 'color.blue',
  '#10B981': 'color.emerald',
  '#F59E0B': 'color.amber',
  '#06B6D4': 'color.cyan',
  '#6366F1': 'color.indigo',
  '#14B8A6': 'color.teal',
  '#84CC16': 'color.lime',
};

function loadEnDict(): Promise<Dict> {
  if (enDict) return Promise.resolve(enDict);
  enLoadPromise ??= import('./locales/en.json').then((mod) => {
    enDict = mod.default;
    return enDict;
  });
  return enLoadPromise;
}

/** Lee el modo de idioma guardado en `localStorage` para evitar parpadeos antes de cargar IndexedDB. */
export function readStoredLanguage(): LanguageMode {
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(LANG_STORAGE_KEY) : null;
    if (raw === 'es' || raw === 'en' || raw === 'system') return raw;
  } catch {
    // Almacenamiento local no disponible (SSR o navegación privada restrictiva)
  }
  return 'system';
}

/** Resuelve el idioma efectivo (`'es'` o `'en'`) según la preferencia del usuario y el navegador. */
export function resolveEffectiveLanguage(mode: LanguageMode = 'system'): Locale {
  if (mode === 'en') return 'en';
  if (mode === 'es') return 'es';
  if (typeof navigator !== 'undefined') {
    const lang = navigator.language || navigator.languages?.[0] || '';
    if (lang.toLowerCase().startsWith('en')) return 'en';
  }
  return 'es';
}

/** Devuelve el idioma efectivo activo actualmente. */
export function getLocale(): Locale {
  return activeLocale;
}

/** Devuelve la etiqueta BCP 47 para formateadores `Intl`. */
export function getIntlLocale(): string {
  return activeLocale === 'en' ? 'en-US' : 'es-ES';
}

/** Aplica el idioma en `localStorage`, carga el diccionario inglés bajo demanda y actualiza `<html lang>`. */
export async function applyLanguage(mode: LanguageMode = 'system'): Promise<Locale> {
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(LANG_STORAGE_KEY, mode);
  } catch {
    // Ignorar error de cuota o modo privado
  }

  const resolved = resolveEffectiveLanguage(mode);
  if (resolved === 'en') await loadEnDict();
  activeLocale = resolved;
  if (typeof document !== 'undefined') {
    document.documentElement.lang = resolved;
  }
  return resolved;
}

/** Establece el idioma de forma síncrona (útil en tests tras precargar el diccionario). */
export function setLocaleSync(locale: Locale, dict?: Dict): void {
  if (locale === 'en' && dict) enDict = dict;
  activeLocale = locale;
  if (typeof document !== 'undefined') {
    document.documentElement.lang = locale;
  }
}

function interpolate(template: string, params?: Record<string, string | number>): string {
  if (!params) return template;
  return template.replace(/\{(\w+)\}/g, (match, key: string) =>
    Object.hasOwn(params, key) ? String(params[key]) : match,
  );
}

/** Traduce una clave del diccionario activo con interpolación opcional `{param}`. */
export function t(key: TranslationKey, params?: Record<string, string | number>): string {
  const dict = activeLocale === 'en' && enDict ? enDict : ES_DICT;
  const raw = dict[key] ?? ES_DICT[key] ?? key;
  return interpolate(raw, params);
}

/** Traduce una clave pluralizada (`_one` / `_other`) usando `Intl.PluralRules`. */
export function tPlural(baseKey: string, count: number, params?: Record<string, string | number>): string {
  const cat = new Intl.PluralRules(activeLocale).select(count);
  const key = (cat === 'one' ? `${baseKey}_one` : `${baseKey}_other`) as TranslationKey;
  return t(key, { n: count, ...params });
}

/** Traduce el nombre canónico de un grupo muscular preservando nombres personalizados. */
export function tMuscle(muscle: string): string {
  const key = MUSCLE_KEYS[muscle];
  return key ? t(key) : muscle;
}

/** Traduce la etiqueta visible de un campo de medida corporal. */
export function tMeasureLabel(key: NumericMeasureKey): string {
  return t(MEASURE_KEYS[key]);
}

/** Traduce el centinela `'Libre'` manteniendo intactos los nombres de rutina del usuario. */
export function tDayName(day: string): string {
  return day === 'Libre' ? t('common.freeWorkout') : day;
}

/** Traduce el nombre descriptivo de un color de rutina por su código hexadecimal. */
export function tRoutineColorName(hex: string): string {
  const key = COLOR_KEYS[hex.toUpperCase()];
  return key ? t(key) : hex;
}
