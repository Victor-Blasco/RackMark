import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  applyLanguage,
  getIntlLocale,
  getLocale,
  resolveEffectiveLanguage,
  setLocaleSync,
  t,
  tDayName,
  tMeasureLabel,
  tMuscle,
  tPlural,
  tRoutineColorName,
} from '../src/i18n';
import en from '../src/i18n/locales/en.json';
import es from '../src/i18n/locales/es.json';
import { sanitizeSettings } from '../src/lib/db';
import {
  CATALOG_EXERCISE_EN,
  CATALOG_EXERCISES,
  CATALOG_EXERCISES_EN,
  DEFAULT_LOAD_TYPES,
  DEFAULT_MUSCLES,
  DEFAULT_SETTINGS,
  getCatalogExercises,
  getRoutineTemplates,
  norm,
} from '../src/lib/seed';
import { allExerciseNames, extractTargetWeight } from '../src/store/exerciseCatalog';
import { fmtDate, short, type State } from '../src/ui/shared';

const extractPlaceholders = (value: string): string[] =>
  [...value.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();

describe('i18n dictionaries integrity', () => {
  it('keeps identical key sets in es.json and en.json', () => {
    expect(Object.keys(en).sort()).toEqual(Object.keys(es).sort());
  });

  it('contains no empty translation values', () => {
    for (const [k, v] of Object.entries(es)) {
      expect(v.trim(), `es.json key "${k}" is empty`).not.toBe('');
    }
    for (const [k, v] of Object.entries(en)) {
      expect(v.trim(), `en.json key "${k}" is empty`).not.toBe('');
    }
  });

  it('keeps identical interpolation placeholders for every key', () => {
    for (const key of Object.keys(es) as (keyof typeof es)[]) {
      expect(extractPlaceholders(en[key]), `placeholder mismatch for "${key}"`).toEqual(
        extractPlaceholders(es[key]),
      );
    }
  });
});

describe('i18n runtime helpers', () => {
  beforeEach(() => {
    setLocaleSync('es');
  });

  afterEach(() => {
    setLocaleSync('es');
  });

  it('resolves explicit and system language modes', () => {
    expect(resolveEffectiveLanguage('es')).toBe('es');
    expect(resolveEffectiveLanguage('en')).toBe('en');

    const orig = Object.getOwnPropertyDescriptor(globalThis.navigator, 'language');
    Object.defineProperty(globalThis.navigator, 'language', { value: 'en-GB', configurable: true });
    expect(resolveEffectiveLanguage('system')).toBe('en');
    Object.defineProperty(globalThis.navigator, 'language', { value: 'es-ES', configurable: true });
    expect(resolveEffectiveLanguage('system')).toBe('es');
    if (orig) Object.defineProperty(globalThis.navigator, 'language', orig);
  });

  it('interpolates parameters and switches locale dynamically', async () => {
    expect(t('nav.routineTitle', { name: 'Push' })).toBe('Rutina Push');
    expect(getIntlLocale()).toBe('es-ES');

    await applyLanguage('en');
    expect(getLocale()).toBe('en');
    expect(getIntlLocale()).toBe('en-US');
    expect(t('nav.routineTitle', { name: 'Push' })).toBe('Push routine');
    expect(fmtDate('2026-04-09')).toBe('04/09/2026');
    expect(short('2026-04-09')).toBe('04/09');

    await applyLanguage('es');
    expect(fmtDate('2026-04-09')).toBe('09/04/2026');
    expect(short('2026-04-09')).toBe('09/04');
  });

  it('handles singular and plural forms in es and en', () => {
    expect(tPlural('common.sets', 1)).toBe('1 serie');
    expect(tPlural('common.sets', 3)).toBe('3 series');

    setLocaleSync('en', en);
    expect(tPlural('common.sets', 1)).toBe('1 set');
    expect(tPlural('common.sets', 3)).toBe('3 sets');
  });

  it('translates canonical muscles, measure labels, free workout day and color names', () => {
    setLocaleSync('en', en);
    expect(tMuscle('Pecho')).toBe('Chest');
    expect(tMuscle('Cuádriceps')).toBe('Quads');
    expect(tMuscle('Mi músculo custom')).toBe('Mi músculo custom');
    expect(tMeasureLabel('waist')).toBe('Waist');
    expect(tDayName('Libre')).toBe('Free workout');
    expect(tDayName('Push')).toBe('Push');
    expect(tRoutineColorName('#A855F7')).toBe('Purple');
  });
});

describe('bilingual catalog and Settings.language (Option A)', () => {
  it('maps every Spanish catalog exercise to English with matching muscles', () => {
    expect(CATALOG_EXERCISES_EN).toHaveLength(CATALOG_EXERCISES.length);
    for (const esName of CATALOG_EXERCISES) {
      const enName = CATALOG_EXERCISE_EN[esName];
      expect(enName, `missing EN mapping for "${esName}"`).toBeTruthy();
      expect(DEFAULT_MUSCLES[norm(enName)]).toEqual(DEFAULT_MUSCLES[norm(esName)]);
    }
    expect(getCatalogExercises('en')).toContain('Bench press');
    expect(DEFAULT_LOAD_TYPES[norm('Pull-ups')]).toBe('weighted');
    expect(DEFAULT_LOAD_TYPES[norm('Assisted pull-ups')]).toBe('assisted');
  });

  it('provides English routine templates with English exercise names', () => {
    const tplEn = getRoutineTemplates('en');
    expect(tplEn.upperLower.routines['Upper A']).toBeDefined();
    expect(tplEn.upperLower.routines['Upper A'][0].name).toBe('Bench press');
    expect(tplEn.upperLower.meta['Upper A']?.sub).toBe('Strength');
  });

  it('defaults Settings.language to system and sanitizes invalid values', () => {
    expect(DEFAULT_SETTINGS.language).toBe('system');
    expect(sanitizeSettings({ language: 'en' }).language).toBe('en');
    expect(sanitizeSettings({ language: 'es' }).language).toBe('es');
    expect(sanitizeSettings({ language: 'fr' }).language).toBe('system');
  });

  it('returns localized catalog names in allExerciseNames and parses English target weights', () => {
    const state = {
      settings: structuredClone(DEFAULT_SETTINGS),
      analysis: { exercises: new Map() },
    } as unknown as State;
    setLocaleSync('en', en);
    const namesEn = allExerciseNames(state);
    expect(namesEn).toContain('Bench press');
    expect(namesEn).not.toContain('Press banca');

    expect(extractTargetWeight('Increase to 82.5 kg next session')).toBe(82.5);
    expect(extractTargetWeight('Target: 60 kg')).toBe(60);
    expect(extractTargetWeight('Sube a 80 kg la próxima vez')).toBe(80);
  });
});
