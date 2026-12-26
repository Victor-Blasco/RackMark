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
import { buildPrompt } from '../src/lib/ai';
import { describeStatus, judge, type ExSession, type ExStats } from '../src/lib/analysis';
import { cardioTypeLabel } from '../src/lib/cardioTypes';
import { sanitizeSettings } from '../src/lib/db';
import { buildDemoDataset } from '../src/lib/demoData';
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
import { formatDayHeading, formatMonthTitle, getWeekdays } from '../src/store/adherenceCalendar';
import { getPerimOptions } from '../src/store/bodyChartConfigs';
import { buildCalcViewModel } from '../src/store/calcSelectors';
import { allExerciseNames, extractTargetWeight } from '../src/store/exerciseCatalog';
import { buildTourDemoLiveWorkout, buildTourDemoRoutines, getTourSteps } from '../src/store/tourSteps';
import { getWizardExperiences, getWizardGoals, getWizardTones, goalPhaseName } from '../src/store/wizardSelectors';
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

describe('Block 3 localized selectors and formatters', () => {
  afterEach(() => {
    setLocaleSync('es');
  });

  it('formats calendar month titles, day headings and weekday initials per locale', () => {
    setLocaleSync('es');
    expect(getWeekdays()).toEqual(['L', 'M', 'X', 'J', 'V', 'S', 'D']);
    expect(formatMonthTitle('2026-11')).toBe('Noviembre 2026');
    expect(formatDayHeading('2026-11-14')).toContain('14');

    setLocaleSync('en', en);
    expect(getWeekdays()).toEqual(['M', 'T', 'W', 'T', 'F', 'S', 'S']);
    expect(formatMonthTitle('2026-11')).toBe('November 2026');
    expect(formatDayHeading('2026-11-14')).toContain('Nov');
  });

  it('translates cardio labels dynamically without altering unknown fallback', () => {
    setLocaleSync('es');
    expect(cardioTypeLabel(1002)).toBe('Correr');
    expect(cardioTypeLabel(9999)).toBe('Cardio');

    setLocaleSync('en', en);
    expect(cardioTypeLabel(1002)).toBe('Running');
    expect(cardioTypeLabel(15005)).toBe('Treadmill');
    expect(cardioTypeLabel(9999)).toBe('Cardio');
  });

  it('evaluates wizard options, phase names and body perimeter labels dynamically', () => {
    setLocaleSync('en', en);
    expect(getWizardGoals().find((g) => g.id === 'bulk')?.label).toBe('Build muscle');
    expect(getWizardExperiences().find((e) => e.id === 'beginner')?.label).toBe('Beginner');
    expect(getWizardTones().find((tone) => tone.id === 'simple')?.label).toBe('Simple & direct');
    expect(goalPhaseName('cut')).toBe('Cut');
    expect(getPerimOptions().find((p) => p.id === 'arms')?.label).toBe('Arms');
  });

  it('formats calculator decimals with dot in English and comma in Spanish', () => {
    const state = {
      settings: structuredClone(DEFAULT_SETTINGS),
      measures: [{ date: '2026-11-01', weight: 80, bf: 15 }],
      wellbeing: [],
      analysis: { sessions: [], byDay: {}, exercises: new Map() },
      calcDraft: { w: '80', r: '5', rir: '1', act: '1.65', goal: '225' },
    } as unknown as State;

    setLocaleSync('es');
    const esVm = buildCalcViewModel(state);
    expect(esVm.ratio).toContain(',');
    expect(esVm.projectionText).toContain('kg/sem');

    setLocaleSync('en', en);
    const enVm = buildCalcViewModel(state);
    expect(enVm.ratio).toContain('.');
    expect(enVm.projectionText).toContain('kg/wk');
  });
});

describe('Block 4 analysis, AI prompt and tour localization', () => {
  afterEach(() => {
    setLocaleSync('es');
  });

  it('localizes judge and describeStatus with language-independent statusCode', () => {
    const sessions: ExSession[] = [
      { date: '2026-10-01', sets: [{ w: 80, r: 10 }, { w: 80, r: 10 }, { w: 80, r: 10 }], top: 80, repsAtTop: 10, volume: 2400, e1rm: 106.7 },
    ];
    const target = { name: 'Bench press', sets: 3, reps: 8, repsMax: 10 };

    setLocaleSync('es');
    const esVerdict = judge(sessions, target);
    expect(esVerdict.statusCode).toBe('raise_load');
    expect(esVerdict.status).toBe('Subir carga');

    setLocaleSync('en', en);
    const enVerdict = judge(sessions, target);
    expect(enVerdict.statusCode).toBe('raise_load');
    expect(enVerdict.status).toBe('Increase load');
    expect(enVerdict.prescription).toContain('Bump to 85 kg');

    const stats: ExStats = {
      name: 'Bench press',
      day: 'Push',
      target,
      sessions,
      last: sessions[0],
      n: 1,
      maxWeight: 80,
      maxE1rm: 106.7,
      statusCode: enVerdict.statusCode,
      status: enVerdict.status,
      statusColor: enVerdict.statusColor,
      prescription: enVerdict.prescription,
    };
    expect(describeStatus(stats)).toContain('Applied rule (Increase load)');
  });

  it('generates English AI prompts for simple and technical tones', () => {
    const payload = { fase: 'bulk', ejercicios: {} };
    const simpleEn = buildPrompt(payload, 'simple', 'en');
    expect(simpleEn).toContain('Weight & physique');
    expect(simpleEn).toContain('USER DATA:');
    expect(simpleEn).not.toContain('DATOS DEL USUARIO:');

    const techEn = buildPrompt(payload, 'technical', 'en');
    expect(techEn).toContain('Body Composition & Energy Balance');
    expect(techEn).toContain('Write in English with scientific rigor');
  });

  it('translates tour steps and demo workout exercise names in English', () => {
    const emptyState = {
      settings: structuredClone(DEFAULT_SETTINGS),
      measures: [],
      analysis: { exercises: new Map() },
    } as unknown as State;
    setLocaleSync('en', en);
    const steps = getTourSteps();
    expect(steps[0]?.title).toBe('Your Home dashboard');
    expect(steps.at(-1)?.title).toBe('Settings & replay tour');

    const routines = buildTourDemoRoutines();
    expect(routines.Push[0]?.name).toBe('Bench press');
    expect(buildTourDemoLiveWorkout(emptyState).day).toBe('Sample');
  });

  it('localizes demo dataset and preserves explicit language mode in English', () => {
    const demo = buildDemoDataset('en', 'en');
    expect(demo.settings.language).toBe('en');
    expect(demo.settings.routines.Push[0]?.name).toBe('Bench press');
    expect(demo.settings.phases.map((p) => p.name)).toEqual(['Lean bulk', 'Cut']);
    expect(demo.settings.ai?.overview?.sections[0]?.title).toBe('Body');
    expect(demo.settings.ai?.overview?.sections[1]?.title).toBe('Strength');
    expect(demo.settings.ai?.byExercise?.['Bench press']?.status).toBe('Consolidating');
    expect(demo.strength.some((row) => row.ref === 'name:Bench press')).toBe(true);
  });
});
