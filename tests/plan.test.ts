import { describe, expect, it } from 'vitest';
import { analyze, weeklyVolume } from '../src/lib/analysis';
import { parseBackup, sanitizeSettings } from '../src/lib/db';
import { importSamsungInWorker } from '../src/lib/samsungWorkerClient';
import {
  CATALOG_EXERCISES,
  DEFAULT_MUSCLES,
  DEFAULT_SETTINGS,
  norm,
} from '../src/lib/seed';
import { buildAdherenceCalendarData, buildMonthGrid } from '../src/store/adherenceCalendar';
import { createAnalyticsActions } from '../src/store/analyticsActions';
import { createCatalogMapActions } from '../src/store/catalogMapActions';
import { buildDayRoutineViewModel } from '../src/store/daySelectors';
import { allExerciseNames, extractTargetWeight } from '../src/store/exerciseCatalog';
import { buildHomeExChartConfig, exerciseChartConfig } from '../src/store/homeChartConfigs';
import { initLogDraft } from '../src/store/logSelectors';
import { activeTabTitle, isValidTab, mobileHeaderTitle } from '../src/store/navigation';
import { buildPhaseAnalytics } from '../src/store/phaseSelectors';
import { createPlanActions } from '../src/store/planActions';
import { createPlanFilterActions } from '../src/store/planFilterActions';
import { createPlanModalActions } from '../src/store/planModalActions';
import {
  distributeWeeklyFreqs,
  getPlanCatalogData,
  plannedVolumeBreakdown,
  plannedWeeklyVolume,
  suggestPrimaryMuscle,
} from '../src/store/planSelectors';
import { createRoutineEditActions } from '../src/store/routineEditActions';
import { applyRoutineTemplateToState } from '../src/store/routineTemplate';
import { buildSessionDetail } from '../src/store/sessionDetailSelectors';
import { volumeCellStatus, volumeRangeForMuscle } from '../src/store/volumeSelectors';
import { createWizardActions } from '../src/store/wizardActions';
import {
  createWizardDraft,
  daysActivityFactor,
  goalCalorieDelta,
  goalPhaseName,
  recommendTemplate,
} from '../src/store/wizardSelectors';
import { createWorkoutLaunchActions } from '../src/store/workoutLaunchActions';
import { initLiveWorkout } from '../src/store/workoutSelectors';
import { fmtMMSS } from '../src/ui/restAudio';
import {
  filterSelectionOptions,
  groupSelectionOptions,
  normalizeSelectionText,
  sortRecentSelectionOptions,
} from '../src/ui/selection';
import { routineColor, routineNames, routineShort, todayIso, type State } from '../src/ui/shared';
import { makePplSettings } from './helpers/makeState';

describe('selection patterns', () => {
  it('normaliza tildes, busca aliases, agrupa y ordena recientes', () => {
    const options = [
      { id: 'bench', label: 'Press banca', aliases: ['bench press'], group: 'Pecho', lastUsedAt: 2 },
      { id: 'row', label: 'Remo sentado', aliases: ['seated row'], group: 'Espalda', lastUsedAt: 3 },
    ];
    expect(normalizeSelectionText('  Press BÁNCA  ')).toBe('press banca');
    expect(filterSelectionOptions(options, 'bench')).toEqual([options[0]]);
    expect([...groupSelectionOptions(options).keys()]).toEqual(['Pecho', 'Espalda']);
    expect(sortRecentSelectionOptions(options).map((option) => option.id)).toEqual(['row', 'bench']);
  });
});

describe('custom routines & dynamic exercise catalog', () => {
  it('sanitizeSettings y analyze soportan rutinas personalizadas y routineMeta', () => {
    const settings = sanitizeSettings({
      routines: {
        'Torso A': [{ name: 'Press banca mancuerna', sets: 3, reps: 8 }],
        'Pierna A': [{ name: 'Sentadilla Hack', sets: 3, reps: 10 }],
      },
      routineMeta: {
        'Torso A': { color: '#3B82F6', sub: 'Fuerza' },
        'Pierna A': { color: 'not-a-color', sub: 'Tren inf.' },
        'Brazos': { color: '#ff6b35', sub: 'Accesorios' },
      },
    });

    expect(Object.keys(settings.routines)).toEqual(['Torso A', 'Pierna A']);
    expect(settings.routineMeta).toEqual({
      'Torso A': { color: '#3B82F6', sub: 'Fuerza' },
      'Pierna A': { sub: 'Tren inf.' },
      'Brazos': { color: '#FF6B35', sub: 'Accesorios' },
    });

    const a = analyze(
      [
        {
          id: 'row-1',
          sessionId: 'sess-1',
          ts: Date.UTC(2026, 10, 10, 18, 0),
          date: '2026-11-10',
          ref: 'name:Press banca mancuerna',
          sets: [{ w: 30, r: 8 }, { w: 30, r: 8 }],
          day: 'Torso A',
        },
      ],
      settings,
    );

    expect(Object.keys(a.byDay)).toEqual(['Torso A', 'Pierna A']);
    expect(a.byDay['Torso A'].map((e) => e.name)).toContain('Press banca mancuerna');
    expect(a.sessions[0]?.day).toBe('Torso A');
  });

  it('parseBackup conserva rutinas personalizadas en settings y strength.day', () => {
    const backup = parseBackup(
      JSON.stringify({
        version: 1,
        exportedAt: '2026-11-14T10:00:00Z',
        strength: [
          {
            id: 's1',
            sessionId: 'sess-fb',
            ts: 1794650400000,
            date: '2026-11-14',
            ref: 'name:Hip Thrust',
            sets: [{ w: 120, r: 10 }],
            day: 'Full Body',
          },
        ],
        cardio: [],
        measures: [],
        wellbeing: [],
        settings: {
          routines: {
            'Full Body': [{ name: 'Hip Thrust', sets: 3, reps: 10 }],
          },
          routineMeta: {
            'Full Body': { color: '#10B981', sub: 'Global' },
          },
        },
      }),
    );

    expect(Object.keys(backup.settings.routines)).toEqual(['Full Body']);
    expect(backup.settings.routineMeta?.['Full Body']).toEqual({ color: '#10B981', sub: 'Global' });
    expect(backup.strength[0]?.day).toBe('Full Body');
  });

  it('allExerciseNames devuelve ejercicios personalizados guardados en customNames', () => {
    const settings = sanitizeSettings({
      customNames: { [`manual:${norm('Remo en polea gironda')}`]: 'Remo en polea gironda' },
      muscles: { [norm('Remo en polea gironda')]: { p: 'Espalda', s: ['Bíceps'] } },
    });
    const fakeState = {
      settings,
      analysis: analyze([], settings),
    } as unknown as State;

    expect(allExerciseNames(fakeState)).toContain('Remo en polea gironda');
  });
});

describe('P2 desktop lab, routineShort & planned volume', () => {
  it('genera abreviaturas cortas sin colisiones y conserva Pu/Pl/Lg', () => {
    expect(routineShort('Push')).toBe('Pu');
    expect(routineShort('Pull')).toBe('Pl');
    expect(routineShort('Leg')).toBe('Lg');
    expect(routineShort('Full Body A')).toBe('FBA');
    expect(routineShort('Full Body B')).toBe('FBB');
    expect(routineShort('Pecho y Tríceps')).toBe('PT');
    expect(routineShort('Pecho')).toBe('Pe');
    expect(routineShort('Pierna')).toBe('Pi');
    expect(routineShort('')).toBe('·');
  });

  it('calcula el volumen semanal planificado sumando principal=1 y secundario=0,5', () => {
    const settings = sanitizeSettings({
      routines: {
        Torso: [
          { name: 'Press Banca X', sets: 4, reps: 8 },
          { name: 'Remo Barra X', sets: 4, reps: 10 },
        ],
      },
      muscles: {
        [norm('Press Banca X')]: { p: 'Pecho', s: ['Tríceps', 'Hombro'] },
        [norm('Remo Barra X')]: { p: 'Espalda', s: ['Bíceps'] },
      },
    });
    const vol = plannedWeeklyVolume(settings);
    expect(vol.get('Pecho')).toBe(4);
    expect(vol.get('Espalda')).toBe(4);
    expect(vol.get('Tríceps')).toBe(2);
    expect(vol.get('Hombro')).toBe(2);
    expect(vol.get('Bíceps')).toBe(2);
  });

  it('suma solo las series válidas registradas por músculo principal y secundario', () => {
    const settings = sanitizeSettings({
      muscles: {
        [norm('Press Banca X')]: { p: 'Pecho', s: ['Tríceps', 'Hombros', 'Tríceps'] },
      },
    });
    const rows = [
      {
        id: 's1',
        sessionId: 'ses1',
        ts: 1,
        date: '2026-11-16',
        ref: 'name:Press Banca X',
        sets: [
          { w: 80, r: 8 },
          { w: 82.5, r: 6 },
          { w: -5, r: 8 },
          { w: 70, r: 0 },
        ],
      },
    ] as Parameters<typeof weeklyVolume>[0];

    const vol = weeklyVolume(rows, settings);
    const week = '2026-11-16';
    expect(vol.get('Pecho')?.get(week)).toBe(2);
    expect(vol.get('Tríceps')?.get(week)).toBe(1);
    expect(vol.get('Hombros')?.get(week)).toBe(1);
  });

  it('no suma sesiones fuera del rango activo de la ventana Volumen', () => {
    const settings = sanitizeSettings({
      muscles: {
        [norm('Press Banca X')]: { p: 'Pecho', s: ['Tríceps'] },
      },
    });
    const rows = [
      { id: 'before', sessionId: 'before', ts: 1, date: '2026-11-12', ref: 'name:Press Banca X', sets: [{ w: 80, r: 8 }, { w: 80, r: 8 }] },
      { id: 'inside', sessionId: 'inside', ts: 2, date: '2026-11-16', ref: 'name:Press Banca X', sets: [{ w: 80, r: 8 }] },
      { id: 'after', sessionId: 'after', ts: 3, date: '2026-11-20', ref: 'name:Press Banca X', sets: [{ w: 80, r: 8 }, { w: 80, r: 8 }] },
    ] as Parameters<typeof weeklyVolume>[0];

    const vol = weeklyVolume(rows, settings, '2026-11-16', '2026-11-18');
    expect(vol.get('Pecho')?.get('2026-11-16')).toBe(1);
    expect(vol.get('Pecho')?.get('2026-11-09')).toBeUndefined();
  });

  it('filtra catálogo en getPlanCatalogData y devuelve vacío en importSamsungInWorker([])', async () => {
    const settings = sanitizeSettings({
      routines: {
        Torso: [{ name: 'Press Banca X', sets: 4, reps: 8 }],
      },
      muscles: {
        [norm('Press Banca X')]: { p: 'Pecho', s: ['Tríceps'] },
        [norm('Sentadilla Hack')]: { p: 'Cuádriceps', s: ['Glúteo'] },
      },
    });
    const recentTs = Date.now() - 2 * 864e5;
    const recentDate = todayIso(new Date(recentTs));
    const strength = [
      { id: 's1', sessionId: 'ses1', ts: recentTs, date: recentDate, ref: 'name:Press Banca X', sets: [{ w: 80, r: 8 }] },
    ];
    const state: State = {
      tab: 'plan',
      strength,
      cardio: [],
      measures: [{ date: recentDate, weight: 75, bf: 14 }],
      wellbeing: [],
      settings,
      analysis: analyze(strength, settings),
      sel: {},
      perimeter: 'waist',
      muscleSel: 'Pecho',
      planRoutine: 'Torso',
    };

    const match = getPlanCatalogData(state, { query: 'sentadilla', routine: 'Torso' });
    expect(match.targetRoutine).toBe('Torso');
    expect(match.items.some((i) => i.name === 'Sentadilla hack')).toBe(true);

    const emptyCatalog = getPlanCatalogData(state, { query: 'zzzznoexiste', routine: 'Torso' });
    expect(emptyCatalog.totalMatches).toBe(0);
    expect(emptyCatalog.items).toEqual([]);

    const emptyImport = await importSamsungInWorker([]);
    expect(emptyImport.strength).toEqual([]);
  });
});

describe('onboarding wizard & athlete profile', () => {
  it('conserva campos válidos de objetivo, experiencia, frecuencia y onboardingCompleted y sanea inválidos', () => {
    const valid = sanitizeSettings({
      onboardingCompleted: true,
      profile: {
        sex: 'mujer',
        age: 29,
        height: 165,
        goal: 'cut',
        experience: 'beginner',
        daysPerWeek: 3,
      },
    });
    expect(valid.onboardingCompleted).toBe(true);
    expect(valid.profile.goal).toBe('cut');
    expect(valid.profile.experience).toBe('beginner');
    expect(valid.profile.daysPerWeek).toBe(3);

    const invalid = sanitizeSettings({
      onboardingCompleted: 'yes',
      profile: {
        sex: 'hombre',
        age: 30,
        height: 175,
        goal: 'olympia',
        experience: 'pro-max',
        daysPerWeek: 12,
      },
    });
    expect(invalid.onboardingCompleted).toBeUndefined();
    expect(invalid.profile.goal).toBeUndefined();
    expect(invalid.profile.experience).toBeUndefined();
    expect(invalid.profile.daysPerWeek).toBeUndefined();
  });

  it('calcula plantilla recomendada, fase inicial, ajuste calórico y factor de actividad', () => {
    expect(recommendTemplate(2, 'intermediate')).toBe('fullBody');
    expect(recommendTemplate(2, 'advanced')).toBe('fullBody');
    expect(recommendTemplate(3, 'beginner')).toBe('fullBody');
    expect(recommendTemplate(3, 'intermediate')).toBe('ppl');
    expect(recommendTemplate(4, 'beginner')).toBe('upperLower');
    expect(recommendTemplate(5, 'advanced')).toBe('ppl');

    expect(goalPhaseName('bulk')).toBe('Volumen limpio');
    expect(goalPhaseName('cut')).toBe('Definición');
    expect(goalPhaseName('recomp')).toBe('Mantenimiento');
    expect(goalPhaseName('strength')).toBe('Fuerza');

    expect(goalCalorieDelta('bulk')).toBe('225');
    expect(goalCalorieDelta('cut')).toBe('-350');
    expect(goalCalorieDelta('recomp')).toBe('0');
    expect(goalCalorieDelta('strength')).toBe('225');

    expect(daysActivityFactor(3)).toBe('1.55');
    expect(daysActivityFactor(5)).toBe('1.65');
    expect(daysActivityFactor(6)).toBe('1.75');
  });

  it('gestiona borrador sin datos fantasma, validación opcional en paso 2 y cierre del wizard de 2 pasos', async () => {
    const emptyProfileSettings = sanitizeSettings({ aiTone: 'simple' });
    const emptyState: State = {
      tab: 'home',
      strength: [],
      cardio: [],
      measures: [],
      wellbeing: [],
      settings: emptyProfileSettings,
      analysis: analyze([], emptyProfileSettings),
      sel: {},
      perimeter: 'waist',
      muscleSel: 'Pecho',
    };
    const emptyDraft = createWizardDraft(emptyState);
    expect(emptyDraft.sex).toBe('');
    expect(emptyDraft.age).toBe('');
    expect(emptyDraft.height).toBe('');

    const settings = sanitizeSettings({
      aiTone: 'simple',
      profile: { sex: 'mujer', age: 26, height: 164, goal: 'recomp', experience: 'beginner', daysPerWeek: 3 },
    });
    const baseState: State = {
      tab: 'home',
      strength: [],
      cardio: [],
      measures: [{ date: '2026-11-15', weight: 61.5, bf: 22 }],
      wellbeing: [],
      settings,
      analysis: analyze([], settings),
      sel: {},
      perimeter: 'waist',
      muscleSel: 'Pecho',
    };

    const draft = createWizardDraft(baseState);
    expect(draft.step).toBe(1);
    expect(draft.sex).toBe('mujer');
    expect(draft.weight).toBe('61.5');
    expect(draft.templateKey).toBe('fullBody');
    expect(draft.aiTone).toBe('simple');

    // Si ya completó el onboarding con rutinas existentes, conserva ('keep'); si no tiene rutinas, ofrece crear más tarde ('none')
    const onboardedWithRoutinesDraft = createWizardDraft({
      ...baseState,
      settings: makePplSettings({ onboardingCompleted: true }),
    });
    expect(onboardedWithRoutinesDraft.templateKey).toBe('keep');
    const onboardedEmptyDraft = createWizardDraft({
      ...baseState,
      settings: { ...baseState.settings, onboardingCompleted: true, routines: {} },
    });
    expect(onboardedEmptyDraft.templateKey).toBe('none');

    // Guardar sin rellenar datos físicos no inventa sex/age/height en profile
    let savedState: State = {
      ...emptyState,
      demoMode: true,
      activeModal: { type: 'wizard', draft: { ...emptyDraft, step: 2, templateKey: 'none' } },
    };
    const wizardCtrl = createWizardActions({
      getState: () => savedState,
      getLastRoutine: () => '',
      setLastRoutine: () => {},
      syncWorkoutRoutineNames: () => {},
      reload: async () => {},
      render: () => {},
      queueSync: () => {},
      toast: () => {},
      persist: async () => {},
      openWizardModal: (nextDraft) => { savedState = { ...savedState, activeModal: { type: 'wizard', draft: nextDraft } }; },
      closeWizardModal: () => { savedState = { ...savedState, activeModal: null }; },
    });
    await wizardCtrl.submitStep();
    expect(savedState.settings.routines).toEqual({});
    expect(savedState.settings.onboardingCompleted).toBe(true);
    expect(savedState.settings.profile.sex).toBeUndefined();
    expect(savedState.settings.profile.age).toBeUndefined();
    expect(savedState.settings.profile.height).toBeUndefined();

    expect(routineNames(DEFAULT_SETTINGS)).toEqual([]);
    let skippedState: State = {
      ...baseState,
      activeModal: { type: 'wizard', draft },
    };
    const skipCtrl = createWizardActions({
      getState: () => skippedState,
      getLastRoutine: () => '',
      setLastRoutine: () => {},
      syncWorkoutRoutineNames: () => {},
      reload: async () => {},
      render: () => {},
      queueSync: () => {},
      toast: () => {},
      persist: async () => {},
      openWizardModal: (nextDraft) => { skippedState = { ...skippedState, activeModal: { type: 'wizard', draft: nextDraft } }; },
      closeWizardModal: () => { skippedState = { ...skippedState, activeModal: null }; },
    });
    skipCtrl.skip();
    expect(skippedState.activeModal).toBeNull();
    expect(skippedState.settings.onboardingCompleted).toBeUndefined();

    // Avance paso 1 -> paso 2 sin error, validación opcional en paso 2 y guardado
    let navState: State = {
      ...baseState,
      demoMode: true,
      activeModal: { type: 'wizard', draft },
    };
    const navCtrl = createWizardActions({
      getState: () => navState,
      getLastRoutine: () => '',
      setLastRoutine: () => {},
      syncWorkoutRoutineNames: () => {},
      reload: async () => {},
      render: () => {},
      queueSync: () => {},
      toast: () => {},
      persist: async () => {},
      openWizardModal: (nextDraft) => { navState = { ...navState, activeModal: { type: 'wizard', draft: nextDraft } }; },
      closeWizardModal: () => { navState = { ...navState, activeModal: null }; },
    });
    await navCtrl.submitStep();
    expect(navState.activeModal?.type).toBe('wizard');
    if (navState.activeModal?.type === 'wizard') {
      expect(navState.activeModal.draft.step).toBe(2);
      expect(navState.activeModal.draft.error).toBeUndefined();
      navCtrl.updateDraft({ age: '5' });
    }
    await navCtrl.submitStep();
    if (navState.activeModal?.type === 'wizard') {
      expect(navState.activeModal.draft.step).toBe(2);
      expect(navState.activeModal.draft.error).toContain('edad válida');
      navCtrl.updateDraft({ age: '26' });
    }
    await navCtrl.submitStep();
    expect(navState.activeModal).toBeNull();
    expect(navState.settings.profile.age).toBe(26);
  });

  it('usa todayIso local, extractTargetWeight sin falsos deltas, telemetría en initLogDraft y fmtMMSS', () => {
    const earlyLocal = new Date(2026, 10, 15, 0, 15, 0);
    expect(todayIso(earlyLocal)).toBe('2026-11-15');
    expect(todayIso(new Date(2026, 0, 5, 23, 59, 0))).toBe('2026-01-05');

    expect(extractTargetWeight('Buen progreso (+2.5 kg vs media reciente)')).toBeNull();
    expect(extractTargetWeight('Sube a 82.5 kg en la próxima sesión')).toBe(82.5);
    expect(extractTargetWeight('Usa 45,5 kg y controla la bajada')).toBe(45.5);
    expect(extractTargetWeight('Objetivo: 100 kg')).toBe(100);

    const settings = sanitizeSettings({});
    const samsungRow = {
      id: 'sam-123',
      sessionId: 'sess-sam-1',
      ts: 1763200000000,
      date: '2026-11-15',
      ref: 'type:10011',
      day: 'Empuje' as const,
      sets: [{ w: 80, r: 8 }, { w: 80, r: 7 }],
      durMin: 18,
      avgHr: 128,
      maxHr: 152,
      minHr: 96,
      kcal: 145,
      note: 'buena técnica',
    };
    const state: State = {
      tab: 'log',
      strength: [samsungRow],
      cardio: [],
      measures: [],
      wellbeing: [],
      settings,
      analysis: analyze([samsungRow], settings),
      sel: {},
      perimeter: 'waist',
      muscleSel: 'Pecho',
    };

    const draft = initLogDraft(state, 'Empuje', '2026-11-15', 'sess-sam-1');
    const bench = draft.exercises.find((e) => e.meta?.id === 'sam-123');
    expect(bench).toBeDefined();
    expect(bench?.meta).toEqual({
      id: 'sam-123',
      ts: 1763200000000,
      durMin: 18,
      avgHr: 128,
      maxHr: 152,
      minHr: 96,
      kcal: 145,
    });

    expect(fmtMMSS(95)).toBe('1:35');
    expect(fmtMMSS(0)).toBe('0:00');
    const live = initLiveWorkout(state, 'Push');
    expect(live.targetRestSec).toBeGreaterThan(0);
  });
});

describe('Onboarding inicial, copy de deportista y persistencia en calculadoras', () => {
  it('abre selector en rutina vacía, muestra ejercicios planificados y grafica ejercicios libres en Home', () => {
    const pplBase = makePplSettings();
    const settings = makePplSettings({
      routines: {
        ...pplBase.routines,
        Vacía: [],
      },
      profile: { sex: 'hombre', age: 28, height: 178, goal: 'cut', daysPerWeek: 3 },
    });
    const emptyState: State = {
      tab: 'home',
      strength: [],
      cardio: [],
      measures: [],
      wellbeing: [],
      settings,
      analysis: analyze([], settings),
      sel: {},
      perimeter: 'arms',
      muscleSel: 'Pecho',
    };

    const pushVm = buildDayRoutineViewModel(emptyState, 'Push');
    expect(pushVm.primary.some((e) => e.name === 'Press de banca')).toBe(true);

    const liveEmpty = initLiveWorkout(emptyState, 'Vacía');
    expect(liveEmpty.pickerMode).toBe('add');

    expect(DEFAULT_MUSCLES.aductores?.p).toBe('Aductores');
    expect(DEFAULT_MUSCLES.adductores?.p).toBe('Aductores');

    const today = todayIso();
    const freeStrength = [
      {
        id: 'free-1',
        sessionId: `manual-${today}-libre`,
        ts: Date.now(),
        date: today,
        ref: 'name:Ejercicio Libre Nuevo',
        sets: [{ w: 40, r: 10 }],
      },
    ];
    const freeState: State = {
      ...emptyState,
      strength: freeStrength,
      analysis: analyze(freeStrength, settings),
    };
    expect(buildHomeExChartConfig(freeState)).not.toBeNull();
  });
});

describe('planificación, catálogo, rutinas y fusiones', () => {
  it('gestiona navegación de Plan, plantillas, creación, renombrado y borrado de rutinas', async () => {
    const settings = makePplSettings();
    const baseState: State = {
      tab: 'home',
      strength: [],
      cardio: [],
      measures: [],
      wellbeing: [],
      settings,
      analysis: analyze([], settings),
      sel: {},
      perimeter: 'waist',
      muscleSel: 'Pecho',
    };

    expect(mobileHeaderTitle({ ...baseState, tab: 'Leg' })).toBe('Rutinas');
    expect(mobileHeaderTitle({ ...baseState, tab: 'plan', planTab: 'phases' })).toBe('Rutinas');
    expect(mobileHeaderTitle({ ...baseState, tab: 'adherence' })).toBe('Análisis');
    expect(activeTabTitle({ ...baseState, tab: 'plan', planTab: 'phases' })).toBe('Fases');
    expect(activeTabTitle({ ...baseState, tab: 'workout', liveWorkout: initLiveWorkout(baseState, 'Push') })).toBe('Entreno en vivo');

    let navTab = 'home';
    let lastRoutine = 'Push';
    const filter = createPlanFilterActions(() => baseState, () => {}, (t) => { navTab = t; });
    filter.setPlanRoutine('Leg');
    expect(baseState.planRoutine).toBe('Leg');

    filter.openPlanTab('phases');
    expect(navTab).toBe('plan');
    expect(baseState.planTab).toBe('phases');

    // Incluso desde planTab 'exercises', openRoutineInPlan siempre abre 'routines'
    baseState.planTab = 'exercises';
    filter.openRoutineInPlan('Pull');
    expect(navTab).toBe('plan');
    expect(baseState.planTab).toBe('routines');
    expect(baseState.planRoutine).toBe('Pull');

    applyRoutineTemplateToState(baseState, 'upperLower', () => lastRoutine, (d) => { lastRoutine = d; }, () => {});
    expect(baseState.planRoutine).toBe('Torso A');

    const modal = createPlanModalActions({
      getState: () => baseState,
      getLastRoutine: () => lastRoutine,
      setLastRoutine: (d) => { lastRoutine = d; },
      setTab: (t) => { navTab = t; },
      persist: async () => {},
      syncWorkoutRoutineNames: () => {},
      addExToDraft: () => {},
      toast: () => {},
    });
    baseState.activeModal = { type: 'routine', mode: 'create', name: '', sub: '', color: '#3B82F6' };
    await modal.saveRoutineModal({ name: 'Full Body', sub: 'Extra', color: '#3B82F6' });
    expect(baseState.planRoutine).toBe('Full Body');

    baseState.activeModal = { type: 'routine', mode: 'edit', oldName: 'Full Body', name: 'Full Body', sub: '', color: '#3B82F6' };
    await modal.saveRoutineModal({ name: 'Brazos', sub: '', color: '#3B82F6' });
    expect(baseState.planRoutine).toBe('Brazos');

    const edits = createRoutineEditActions({
      getState: () => baseState,
      getLastRoutine: () => lastRoutine,
      setLastRoutine: (d) => { lastRoutine = d; },
      persist: async () => {},
      render: () => {},
      syncWorkoutRoutineNames: () => {},
      askConfirm: async () => true,
      toast: () => {},
    });
    await edits.removeRoutineDay('Brazos');
    expect(baseState.planRoutine).toBe('Torso A');
  });

  it('filtra catálogo con búsqueda NFD multi-músculo y abre modales de ejercicio', () => {
    const settings = makePplSettings();
    const state: State = {
      tab: 'plan',
      planTab: 'routines',
      planRoutine: 'Push',
      strength: [],
      cardio: [],
      measures: [],
      wellbeing: [],
      settings,
      analysis: analyze([], settings),
      sel: {},
      perimeter: 'waist',
      muscleSel: 'Pecho',
    };

    // Búsqueda sin tildes/mayúsculas y filtro multi-músculo priorizando primarios
    const noAccents = getPlanCatalogData(state, { query: 'BICEPS' });
    expect(noAccents.items.some((i) => i.name.includes('bíceps'))).toBe(true);

    const multi = getPlanCatalogData(state, { muscles: ['Pecho', 'Tríceps'] });
    expect(multi.items.length).toBeGreaterThan(0);
    expect(multi.items.every((i) => ['Pecho', 'Tríceps'].includes(i.primary ?? '') || i.secondary.some((s) => s === 'Pecho' || s === 'Tríceps'))).toBe(true);
    expect(['Pecho', 'Tríceps']).toContain(multi.items[0]?.primary);

    const actions = createPlanActions({
      getState: () => state,
      getLastRoutine: () => 'Push',
      setLastRoutine: () => {},
      persist: async () => {},
      render: () => {},
      setTab: () => {},
      navigateTab: () => {},
      syncWorkoutRoutineNames: () => {},
      addExToDraft: () => {},
      askConfirm: async () => true,
      toast: () => {},
      startWorkoutDay: async () => {},
      openLogDay: async () => {},
      runAiAnalysis: () => {},
      retryAiAnalysis: () => {},
      dismissAiJob: () => {},
      openWizard: () => {},
    });
    actions.openRoutineExercisePicker('Pull');
    expect(state.activeModal).toEqual({ type: 'routineExercisePicker', routine: 'Pull' });
    actions.openExerciseModal({ routine: 'Pull', initialName: 'Remo Gironda' });
    expect(state.activeModal).toEqual({ type: 'exercise', routine: 'Pull', initialName: 'Remo Gironda' });
  });

  it('preserva RIR, evita duplicados, valida modales inline y avisa en borrado activo', async () => {
    const settings = makePplSettings();
    const dupSettings = makePplSettings({
      routines: {
        ...settings.routines,
        Push: [
          { name: 'Press de banca', sets: 3, reps: 10 },
          { name: 'Press de banca', sets: 3, reps: 10 },
        ],
      },
    });
    const state: State = {
      tab: 'Push',
      strength: [
        {
          id: 's-rir',
          sessionId: 'manual:2026-11-20:Push',
          ts: Date.parse('2026-11-20T18:00:00Z'),
          date: '2026-11-20',
          ref: 'name:Press de banca',
          day: 'Push',
          sets: [{ w: 80, r: 8, rir: 2, restSec: 120 }],
        },
      ],
      cardio: [],
      measures: [],
      wellbeing: [],
      settings: dupSettings,
      analysis: analyze(
        [{ id: 's-rir', sessionId: 'manual:2026-11-20:Push', ts: 1, date: '2026-11-20', ref: 'name:Press de banca', day: 'Push', sets: [{ w: 80, r: 8, rir: 2 }] }],
        dupSettings,
      ),
      sel: { Push: 'Press de banca' },
      dayExtra: { Push: true },
      ranges: { Push: '3M' },
      customRanges: { Push: { from: '2026-10-01' } },
      perimeter: 'waist',
      muscleSel: 'Pecho',
    };

    // initLogDraft conserva s.rir y no duplica ejercicios repetidos en rutina
    const draft = initLogDraft(state, 'Push', '2026-11-20');
    expect(draft.exercises.filter((e) => norm(e.name) === norm('Press de banca'))).toHaveLength(1);
    expect(draft.exercises[0]?.sets[0]?.rir).toBe(2);
    expect(state.analysis.byDay.Push?.filter((e) => norm(e.name) === norm('Press de banca'))).toHaveLength(1);

    // RoutineEdit: impedir duplicados + quitar por nombre + aviso en confirmación si hay entreno activo
    const toasts: string[] = [];
    const confirms: { title: string; message: string }[] = [];
    state.liveWorkout = initLiveWorkout(state, 'Push');
    state.logDraft = initLogDraft(state, 'Push', '2026-11-21');
    const launch = createWorkoutLaunchActions({
      getState: () => state,
      setTab: (t) => { state.tab = t; },
      render: () => {},
      saveDraft: (d) => { state.logDraft = d; },
      saveLive: (l) => { state.liveWorkout = l; },
      askConfirm: async () => true,
    });
    const edits = createRoutineEditActions({
      getState: () => state,
      getLastRoutine: () => 'Push',
      setLastRoutine: () => {},
      persist: async () => {},
      render: () => {},
      syncWorkoutRoutineNames: launch.syncWorkoutRoutineNames,
      askConfirm: async (opts) => {
        confirms.push({ title: opts.title, message: opts.message });
        return false;
      },
      toast: (m) => { toasts.push(m); },
    });

    await edits.quickAddToRoutine('Push', 'Press de banca');
    expect(toasts.at(-1)).toContain('ya está en Push');
    await edits.removeRoutineExByName('Push', 'Press de banca');
    expect(state.settings.routines.Push).toHaveLength(0);
    await edits.quickAddToRoutine('Push', 'Press de banca');
    await edits.quickAddToRoutine('Push', 'Fondos');
    await edits.changeRoutineExName('Push', 1, 'Press de banca');
    expect(state.settings.routines.Push[1]?.name).toBe('Fondos');
    expect(toasts.at(-1)).toContain('ya está en Push');

    // Aviso en confirmación al borrar rutina o aplicar plantilla con entreno activo
    await edits.removeRoutineDay('Push');
    expect(confirms.at(-1)?.message).toContain('Tienes un entreno o borrador activo de "Push"');
    await edits.applyTemplate('upperLower');
    expect(confirms.at(-1)?.message).toContain('pasará a modo «Libre»');

    // syncWorkoutRoutineNames() sin args pasa tanto liveWorkout como logDraft huérfanos a 'Libre'
    const { Push: _removed, ...restRoutines } = state.settings.routines;
    state.settings = { ...state.settings, routines: restRoutines };
    launch.syncWorkoutRoutineNames();
    expect(state.liveWorkout?.day).toBe('Libre');
    expect(state.logDraft?.day).toBe('Libre');

    // saveRoutineModal / saveExerciseModal validan inline y renombra settings ANTES de setTab
    let validDuringSetTab = false;
    const modal = createPlanModalActions({
      getState: () => state,
      getLastRoutine: () => 'Pull',
      setLastRoutine: () => {},
      setTab: (t) => {
        validDuringSetTab = isValidTab(state, t);
        state.tab = t;
      },
      persist: async () => {},
      syncWorkoutRoutineNames: launch.syncWorkoutRoutineNames,
      addExToDraft: () => {},
      toast: (m) => { toasts.push(m); },
    });
    state.tab = 'Pull';
    state.sel.Pull = 'Jalones al pecho';
    state.dayExtra = { Pull: true };
    state.ranges = { Pull: '6M' };
    state.customRanges = { Pull: { from: '2026-06-01' } };
    state.activeModal = { type: 'routine', mode: 'edit', oldName: 'Pull', name: 'Pull', sub: '', color: '#3B82F6' };

    const dupErr = await modal.saveRoutineModal({ name: 'Leg', sub: '', color: '#3B82F6' });
    expect(dupErr).toContain('Ya existe');
    const resErr = await modal.saveRoutineModal({ name: 'plan', sub: '', color: '#3B82F6' });
    expect(resErr).toContain('reservado');
    const okErr = await modal.saveRoutineModal({ name: 'Tirón Pro', sub: 'Espalda', color: '#3B82F6' });
    expect(okErr).toBeUndefined();
    expect(validDuringSetTab).toBe(true);
    expect(state.tab).toBe('Tirón Pro');
    expect(state.sel['Tirón Pro']).toBe('Jalones al pecho');
    expect(state.dayExtra?.['Tirón Pro']).toBe(true);
    expect(state.ranges?.['Tirón Pro']).toBe('6M');
    expect(state.customRanges?.['Tirón Pro']).toEqual({ from: '2026-06-01' });

    state.activeModal = { type: 'exercise', routine: 'Leg' };
    const exErr = await modal.saveExerciseModal({ name: 'Press de banca', primary: 'Pecho', secondary: [], sets: 3, reps: 10, routine: 'Leg' });
    expect(exErr).toContain('Ya existe');
  });

  it('protege mergeExercises contra ciclos, migra rutinas/notas/borradores y resuelve alias en allExerciseNames', async () => {
    const settings = sanitizeSettings({
      routines: { Push: [{ name: 'Press máquina viejo', sets: 3, reps: 10 }, { name: 'Fondos', sets: 3, reps: 12 }] },
      notes: { 'Press máquina viejo': 'Asiento nivel 4' },
    });
    const toasts: string[] = [];
    const state: State = {
      tab: 'plan',
      strength: [],
      cardio: [],
      measures: [],
      wellbeing: [],
      settings,
      analysis: analyze([], settings),
      sel: {},
      perimeter: 'arms',
      muscleSel: 'Pecho',
      liveWorkout: {
        date: '2026-11-20',
        day: 'Push',
        startedAt: 1000,
        curIdx: 0,
        targetRestSec: 90,
        exercises: [{ name: 'Press máquina viejo', done: false, sets: [{ w: 50, r: 10, done: false }], note: '' }],
      },
      logDraft: {
        date: '2026-11-20',
        day: 'Push',
        exercises: [{ name: 'Press máquina viejo', done: false, sets: [{ w: 50, r: 10, done: false }], note: '' }],
      },
    };
    const savedLive: unknown[] = [];
    const savedDrafts: unknown[] = [];
    const catActions = createCatalogMapActions({
      getState: () => state,
      persist: async () => {},
      askConfirm: async () => true,
      saveLive: (live) => { savedLive.push(live); },
      saveDraft: (draft) => { savedDrafts.push(draft); },
      toast: (m) => { toasts.push(m); },
    });

    await catActions.mergeExercises('Press máquina viejo', 'Press de banca');
    expect(state.settings.aliases['Press máquina viejo']).toBe('Press de banca');
    expect(state.settings.routines.Push.map((r) => r.name)).toEqual(['Press de banca', 'Fondos']);
    expect(state.settings.notes['Press de banca']).toBe('Asiento nivel 4');
    expect(state.settings.notes['Press máquina viejo']).toBeUndefined();
    expect(state.liveWorkout?.exercises[0].name).toBe('Press de banca');
    expect(state.logDraft?.exercises[0].name).toBe('Press de banca');
    expect(savedLive).toHaveLength(1);
    expect(savedDrafts).toHaveLength(1);
    expect(allExerciseNames(state)).not.toContain('Press máquina viejo');

    // Rechaza ciclo B -> A cuando A -> B existe
    await catActions.mergeExercises('Press de banca', 'Press máquina viejo');
    expect(state.settings.aliases['Press de banca']).toBeUndefined();
    expect(toasts.some((t) => /ciclo/i.test(t))).toBe(true);
  });

  it('filtra candidatos por músculo NFD y devuelve vacío cuando no hay coincidencias', () => {
    const settings = makePplSettings();
    const state: State = {
      tab: 'plan',
      planTab: 'routines',
      planRoutine: 'Push',
      strength: [],
      cardio: [],
      measures: [],
      wellbeing: [],
      settings,
      analysis: analyze([], settings),
      sel: {},
      perimeter: 'arms',
      muscleSel: 'Pecho',
    };

    const byMuscle = getPlanCatalogData(state, {
      query: 'pecho',
      candidates: ['Press de banca', 'Jalones al pecho'],
      routine: 'Push',
    });
    expect(byMuscle.items.some((i) => i.name === 'Press de banca' && i.primary === 'Pecho')).toBe(true);

    const noMatch = getPlanCatalogData(state, {
      query: 'xyz999',
      candidates: ['Press de banca'],
      routine: 'Push',
    });
    expect(noMatch.totalMatches).toBe(0);
    expect(noMatch.items).toEqual([]);
  });

  it('catálogo de 60 ejercicios limpios, respaldo legacy, renombrado completo, borrado total y restauración', async () => {
    expect(CATALOG_EXERCISES).toHaveLength(60);
    expect(DEFAULT_MUSCLES[norm('Jalones al pecho')]?.p).toBe('Espalda');

    const settings = makePplSettings();
    const today = todayIso();
    const state: State = {
      tab: 'plan',
      planTab: 'exercises',
      showAllExerciseMap: true,
      strength: [
        {
          id: 'st-1',
          sessionId: 'ses-1',
          ts: 1,
          date: today,
          ref: 'name:Curl de bíceps con barra',
          day: 'Pull',
          sets: [{ w: 30, r: 10 }],
        },
        {
          id: 'st-2',
          sessionId: 'ses-2',
          ts: 2,
          date: today,
          ref: 'name:Hip thrust',
          day: 'Leg',
          sets: [{ w: 120, r: 8 }],
        },
      ],
      cardio: [],
      measures: [],
      wellbeing: [],
      settings: {
        ...settings,
        routines: {
          ...settings.routines,
          Pull: [...settings.routines.Pull, { name: 'Curl de bíceps con barra', sets: 3, reps: 10 }],
          Leg: [...settings.routines.Leg, { name: 'Hip thrust', sets: 3, reps: 8 }],
        },
        notes: { 'Curl de bíceps con barra': 'Codos fijos' },
      },
      analysis: analyze([], settings),
      sel: { home: 'Curl de bíceps con barra', Pull: 'Curl de bíceps con barra' },
      perimeter: 'arms',
      muscleSel: 'Bíceps',
    };
    state.analysis = analyze(state.strength, state.settings);

    const putRows: unknown[] = [];
    const deletedIds: string[] = [];
    const confirmMsgs: string[] = [];
    let confirmAnswer = true;
    const catActions = createCatalogMapActions({
      getState: () => state,
      persist: async () => {
        state.analysis = analyze(state.strength, state.settings);
      },
      askConfirm: async (opts) => {
        confirmMsgs.push(opts.message);
        return confirmAnswer;
      },
      toast: () => {},
      putStrength: async (rows) => { putRows.push(...rows); },
      deleteStrength: async (id) => { deletedIds.push(id); },
    });

    // Colisión al renombrar rechaza sin sobrescribir
    const dupErr = await catActions.renameExercise('Curl de bíceps con barra', 'Curl martillo');
    expect(dupErr).toContain('Curl martillo');

    // Renombrado completo migra historial, rutinas, notas, músculos y oculta el nombre predeterminado anterior
    const renameErr = await catActions.renameExercise('Curl de bíceps con barra', 'Curl barra Z');
    expect(renameErr).toBeUndefined();
    expect(putRows).toHaveLength(1);
    expect(state.strength[0].ref).toBe('name:Curl barra Z');
    expect(state.settings.routines.Pull.some((r) => r.name === 'Curl barra Z')).toBe(true);
    expect(state.settings.notes['Curl barra Z']).toBe('Codos fijos');
    expect(state.settings.hiddenExercises).toContain(norm('Curl de bíceps con barra'));
    expect(allExerciseNames(state)).toContain('Curl barra Z');
    expect(allExerciseNames(state)).not.toContain('Curl de bíceps con barra');

    // Cancelar borrado no toca nada
    confirmAnswer = false;
    expect(await catActions.deleteExercise('Hip thrust')).toBe(false);
    expect(state.strength).toHaveLength(2);

    // Confirmar borrado total elimina historial, rutinas y oculta si es predeterminado
    confirmAnswer = true;
    expect(await catActions.deleteExercise('Hip thrust')).toBe(true);
    expect(confirmMsgs[1]).toContain('1 rutina');
    expect(confirmMsgs[1]).toContain('1 sesión del historial');
    expect(deletedIds).toEqual(['st-2']);
    expect(state.strength).toHaveLength(1);
    expect(state.settings.routines.Leg.some((r) => r.name === 'Hip thrust')).toBe(false);
    expect(state.settings.hiddenExercises).toContain(norm('Hip thrust'));
    expect(state.settings.hiddenExercises).toHaveLength(2);
    expect(allExerciseNames(state)).not.toContain('Hip thrust');

    // Volver a crear un ejercicio oculto lo desoculta automáticamente
    const modal = createPlanModalActions({
      getState: () => state,
      getLastRoutine: () => 'Leg',
      setLastRoutine: () => {},
      setTab: () => {},
      persist: async () => {},
      syncWorkoutRoutineNames: () => {},
      addExToDraft: () => {},
      toast: () => {},
    });
    const recreateErr = await modal.saveExerciseModal({
      name: 'Hip thrust',
      primary: 'Glúteo',
      secondary: ['Isquios'],
      sets: 3,
      reps: 10,
      routine: '',
    });
    expect(recreateErr).toBeUndefined();
    expect(allExerciseNames(state)).toContain('Hip thrust');
    expect(state.settings.hiddenExercises).not.toContain(norm('Hip thrust'));

    // Restaurar predeterminados limpia hiddenExercises
    await catActions.restoreDefaultExercises();
    expect(state.settings.hiddenExercises).toBeUndefined();
    expect(allExerciseNames(state)).toContain('Curl de bíceps con barra');
  });

  it('excluye el ejercicio origen de las opciones elegibles como destino al fusionar', () => {
    const settings = sanitizeSettings({});
    const strength = [
      { id: 'm1', sessionId: 'sm1', ts: 1, date: todayIso(), ref: 'name:Sóleo Sentado', sets: [{ w: 40, r: 15 }] },
    ];
    const state: State = {
      tab: 'plan',
      planTab: 'exercises',
      strength,
      cardio: [],
      measures: [],
      wellbeing: [],
      settings,
      analysis: analyze(strength, settings),
      sel: {},
      mergeFrom: 'Sóleo Sentado',
      perimeter: 'arms',
      muscleSel: 'Pecho',
    };

    const other = state.mergeFrom;
    const candidates = [...new Set([...allExerciseNames(state), ...state.analysis.exercises.keys()])]
      .filter((n) => !other || norm(n) !== norm(other))
      .sort((a, b) => a.localeCompare(b, 'es'));

    expect(allExerciseNames(state)).toContain('Sóleo Sentado');
    const catalog = getPlanCatalogData(state, { candidates, routine: 'merge' });
    expect(catalog.items.some((i) => norm(i.name) === norm('Sóleo Sentado'))).toBe(false);
    expect(catalog.totalMatches).toBe(candidates.length);
  });

  it('buildDayRoutineViewModel mantiene el orden de los ejercicios planificados de la rutina', () => {
    const today = todayIso();
    const settings = sanitizeSettings({
      routines: {
        Push: [
          { name: 'Press inclinado con mancuernas', sets: 3, reps: 10 },
          { name: 'Press de banca', sets: 3, reps: 8 },
        ],
      },
    });
    const strength = [
      { id: 's1', sessionId: 'sess-b5', ts: Date.now(), date: today, ref: 'name:Press de banca', day: 'Push' as const, sets: [{ w: 80, r: 8, done: true }] },
    ];
    const state: State = {
      tab: 'Push',
      strength,
      cardio: [],
      measures: [],
      wellbeing: [],
      settings,
      analysis: analyze(strength, settings),
      sel: {},
      perimeter: 'arms',
      muscleSel: 'Pecho',
    };

    const vm = buildDayRoutineViewModel(state, 'Push');
    expect(vm.primary.map((e) => e.name)).toEqual(['Press inclinado con mancuernas', 'Press de banca']);
    expect(vm.visibleList.map((e) => e.name)).toEqual(['Press inclinado con mancuernas', 'Press de banca']);
  });

  it('soporta frecuencia semanal por rutina, desglose, aviso sin músculo, Espalda en RDL y sugerencia muscular', async () => {
    expect(DEFAULT_MUSCLES[norm('Peso muerto rumano')]?.s).toContain('Espalda');
    expect(DEFAULT_MUSCLES[norm('RDL')]?.s).toContain('Espalda');

    expect(suggestPrimaryMuscle('Remo en polea gironda')).toBe('Espalda');
    expect(suggestPrimaryMuscle('Remo gironda')).toBe('Espalda');
    expect(suggestPrimaryMuscle('Curl femoral tumbado')).toBe('Isquios');
    expect(suggestPrimaryMuscle('Ejercicio raro XYZ')).toBeUndefined();
    expect(suggestPrimaryMuscle('')).toBeUndefined();

    const settings = sanitizeSettings({
      routines: {
        Push: [{ name: 'Press de banca', sets: 3, reps: 8 }],
        Pull: [
          { name: 'Jalón al pecho', sets: 3, reps: 10 },
          { name: 'Remo fantasma', sets: 3, reps: 10 },
        ],
        Leg: [{ name: 'Peso muerto rumano', sets: 4, reps: 8 }],
      },
      routineMeta: {
        Push: { color: '#A855F7' },
        Pull: { color: '#3B82F6', freq: 2 },
        Leg: { color: '#10B981', freq: 0 },
      },
    });

    const vol = plannedWeeklyVolume(settings);
    expect(vol.get('Pecho')).toBe(3);
    expect(vol.get('Espalda')).toBe(6);
    expect(vol.get('Cuádriceps')).toBe(0);

    const breakdown = plannedVolumeBreakdown(settings);
    expect(breakdown.totalWeeklySessions).toBe(3);
    expect(breakdown.totalPlannedSets).toBe(15);
    expect(breakdown.unmapped).toEqual([{ routine: 'Pull', exercise: 'Remo fantasma' }]);
    expect(breakdown.byMuscle.get('Espalda')).toEqual([
      { routine: 'Pull', freq: 2, exercise: 'Jalón al pecho', sets: 3, factor: 1, effective: 6 },
    ]);

    // Con frecuencia 1 en Leg, Peso muerto rumano suma 2 series efectivas (4 × 0,5) a Espalda
    const withLegSettings = sanitizeSettings({
      ...settings,
      routineMeta: { ...settings.routineMeta, Leg: { color: '#10B981' } },
    });
    expect(plannedWeeklyVolume(withLegSettings).get('Espalda')).toBe(8);

    const state: State = {
      tab: 'plan',
      strength: [],
      cardio: [],
      measures: [],
      wellbeing: [],
      settings,
      analysis: analyze([], settings),
      sel: {},
      perimeter: 'arms',
      muscleSel: 'Pecho',
    };

    // Actions: changeRoutineFreq con clamp 0..6 y limpieza al volver a 1
    let persisted = 0;
    const editActions = createRoutineEditActions({
      getState: () => state,
      getLastRoutine: () => 'Push',
      setLastRoutine: () => {},
      persist: async () => { persisted++; },
      render: () => {},
      syncWorkoutRoutineNames: () => {},
      askConfirm: async () => true,
      toast: () => {},
    });
    await editActions.changeRoutineFreq('Pull', 9);
    expect(state.settings.routineMeta?.Pull?.freq).toBe(6);
    await editActions.changeRoutineFreq('Pull', 1);
    expect(state.settings.routineMeta?.Pull?.freq).toBeUndefined();
    await editActions.changeRoutineFreq('Pull', -2);
    expect(state.settings.routineMeta?.Pull?.freq).toBe(0);
    await editActions.changeRoutineFreq('Pull', 2);
    expect(state.settings.routineMeta?.Pull?.freq).toBe(2);
    expect(persisted).toBe(4);

    // saveRoutineModal en modo edit preserva freq
    state.activeModal = { type: 'routine', mode: 'edit', oldName: 'Pull', name: 'Pull', sub: 'Tirón', color: '#3B82F6' };
    const modalActions = createPlanModalActions({
      getState: () => state,
      getLastRoutine: () => 'Push',
      setLastRoutine: () => {},
      setTab: () => {},
      persist: async () => {},
      syncWorkoutRoutineNames: () => {},
      addExToDraft: () => {},
      toast: () => {},
    });
    await modalActions.saveRoutineModal({ name: 'Pull', sub: 'Tirón Pro', color: '#3B82F6' });
    expect(state.settings.routineMeta?.Pull).toEqual({ color: '#3B82F6', sub: 'Tirón Pro', freq: 2 });

    // saveRoutineModal acepta colores hex personalizados, expande #RGB, bloquea reservados y hace fallback si es inválido
    state.activeModal = { type: 'routine', mode: 'edit', oldName: 'Pull', name: 'Pull', sub: 'Tirón Pro', color: '#3B82F6' };
    await modalActions.saveRoutineModal({ name: 'Pull', sub: 'Tirón Pro', color: '#ff6b35' });
    expect(state.settings.routineMeta?.Pull?.color).toBe('#FF6B35');

    state.activeModal = { type: 'routine', mode: 'edit', oldName: 'Pull', name: 'Pull', sub: 'Tirón Pro', color: '#FF6B35' };
    await modalActions.saveRoutineModal({ name: 'Pull', sub: 'Tirón Pro', color: '#0f8' });
    expect(state.settings.routineMeta?.Pull?.color).toBe('#00FF88');

    state.activeModal = { type: 'routine', mode: 'edit', oldName: 'Pull', name: 'Pull', sub: 'Tirón Pro', color: '#00FF88' };
    const reservedColorErr = await modalActions.saveRoutineModal({ name: 'Pull', sub: 'Tirón Pro', color: '#F43F5E' });
    expect(reservedColorErr).toContain('reservado');
    expect(state.settings.routineMeta?.Pull?.color).toBe('#00FF88');

    await modalActions.saveRoutineModal({ name: 'Pull', sub: 'Tirón Pro', color: 'not-a-color' });
    expect(state.settings.routineMeta?.Pull?.color).toBe('#00FF88');
  });

  it('conecta profile.daysPerWeek con reparto de plantillas, acciones rápidas y aviso en Simulador', async () => {
    expect(distributeWeeklyFreqs(['Push', 'Pull', 'Leg'], 6)).toEqual({ Push: 2, Pull: 2, Leg: 2 });
    expect(distributeWeeklyFreqs(['Push', 'Pull', 'Leg'], 5)).toEqual({ Push: 2, Pull: 2, Leg: 1 });

    const settings = makePplSettings({
      profile: { sex: 'hombre', age: 28, height: 178, daysPerWeek: 5 },
    });
    const state: State = {
      tab: 'plan',
      strength: [],
      cardio: [],
      measures: [],
      wellbeing: [],
      settings,
      analysis: analyze([], settings),
      sel: {},
      perimeter: 'arms',
      muscleSel: 'Pecho',
    };

    // Desajuste inicial: PPL por defecto suma 3 d/sem frente a perfil = 5 d/sem
    expect(plannedVolumeBreakdown(state.settings).totalWeeklySessions).toBe(3);
    expect(state.settings.profile.daysPerWeek).toBe(5);

    // applyRoutineTemplateToState reparte automáticamente según targetDays = 5
    applyRoutineTemplateToState(state, 'ppl', () => 'Push', () => {}, () => {}, 5);
    expect(state.settings.routineMeta?.Push?.freq).toBe(2);
    expect(state.settings.routineMeta?.Pull?.freq).toBe(2);
    expect(state.settings.routineMeta?.Leg?.freq).toBeUndefined();

    // Acciones distributeFreqsToProfileDays y syncProfileDaysToPlan
    const toasts: string[] = [];
    const actions = createRoutineEditActions({
      getState: () => state,
      getLastRoutine: () => 'Push',
      setLastRoutine: () => {},
      persist: async () => {},
      render: () => {},
      syncWorkoutRoutineNames: () => {},
      askConfirm: async () => true,
      toast: (m) => toasts.push(m),
    });

    await actions.syncProfileDaysToPlan(4);
    expect(state.settings.profile.daysPerWeek).toBe(4);
    expect(toasts.at(-1)).toContain('4 d/sem');

    await actions.distributeFreqsToProfileDays();
    expect(state.settings.routineMeta?.Push?.freq).toBe(2);
    expect(state.settings.routineMeta?.Pull?.freq).toBeUndefined();
    expect(state.settings.routineMeta?.Leg?.freq).toBeUndefined();
  });

  it('separa En rutina de Fuera de rutina (incluyendo extras cruzados), infiere series×reps en quickAddToRoutine y ofrece + Añadir', async () => {
    const today = todayIso();
    const settings = sanitizeSettings({
      routines: {
        Push: [
          { name: 'Press de banca', sets: 3, reps: 8 },
          { name: 'Elevaciones laterales', sets: 4, reps: 15 },
        ],
        Pull: [{ name: 'Jalón al pecho', sets: 3, reps: 10 }],
      },
    });
    const strength = [
      // Press horizontal guardado con day='Push' aunque ya no está en settings.routines.Push
      {
        id: 'h1',
        sessionId: 'sess-push-old',
        ts: Date.now() - 864e5 * 2,
        date: today,
        ref: 'name:Press horizontal en máquina',
        day: 'Push' as const,
        sets: [{ w: 50, r: 9, done: true }, { w: 50, r: 7, done: true }],
      },
      // Elevaciones laterales (que pertenece a Push) hecho como extra puntual dentro de una sesión Pull
      {
        id: 'h2',
        sessionId: 'sess-pull-extra',
        ts: Date.now() - 864e5,
        date: today,
        ref: 'name:Elevaciones laterales',
        day: 'Pull' as const,
        sets: [{ w: 12.5, r: 14, done: true }, { w: 12.5, r: 12, done: true }, { w: 12.5, r: 12, done: true }],
      },
    ];
    const state: State = {
      tab: 'Push',
      strength,
      cardio: [],
      measures: [],
      wellbeing: [],
      settings,
      analysis: analyze(strength, settings),
      sel: {},
      perimeter: 'arms',
      muscleSel: 'Pecho',
    };

    // 1. En Push, solo los 2 de la plantilla están en primary; Press horizontal va a Fuera de rutina (extraAll)
    const pushVm = buildDayRoutineViewModel(state, 'Push');
    expect(pushVm.primary.map((e) => e.name)).toEqual(['Press de banca', 'Elevaciones laterales']);
    expect(pushVm.extraAll.some((e) => e.name === 'Press horizontal en máquina')).toBe(true);
    expect(pushVm.primary.some((e) => e.name === 'Press horizontal en máquina')).toBe(false);

    // 2. En Pull, Elevaciones laterales hecho en sess-pull-extra aparece en extraAll sin contaminar settings.routines.Pull
    const pullVm = buildDayRoutineViewModel(state, 'Pull');
    expect(pullVm.primary.map((e) => e.name)).toEqual(['Jalón al pecho']);
    expect(pullVm.extraAll[0]?.name).toBe('Elevaciones laterales');
    expect(state.settings.routines.Pull.map((r) => r.name)).toEqual(['Jalón al pecho']);

    // 3. quickAddToRoutine infiere sets×reps desde la última sesión si se omiten
    const toasts: string[] = [];
    const edits = createRoutineEditActions({
      getState: () => state,
      getLastRoutine: () => 'Push',
      setLastRoutine: () => {},
      persist: async () => {},
      render: () => {},
      syncWorkoutRoutineNames: () => {},
      askConfirm: async () => true,
      toast: (m) => toasts.push(m),
    });
    await edits.quickAddToRoutine('Push', 'Press horizontal en máquina');
    const added = state.settings.routines.Push.find((r) => r.name === 'Press horizontal en máquina');
    expect(added).toEqual({ name: 'Press horizontal en máquina', sets: 2, reps: 9 });
    expect(toasts.at(-1)).toContain('2×9');
  });

  it('redirige tab al borrar rutina activa o aplicar plantilla, conserva sel.home y actualiza S.sel al fusionar ejercicios', async () => {
    const settings = makePplSettings();
    const state: State = {
      tab: 'Push',
      strength: [],
      cardio: [],
      measures: [],
      wellbeing: [],
      settings,
      analysis: analyze([], settings),
      sel: { home: 'Press de banca', Push: 'Press de banca' },
      dayExtra: { Push: true },
      ranges: { Push: '3M' },
      perimeter: 'arms',
      muscleSel: 'Pecho',
    };
    const tabs: string[] = [];
    const edits = createRoutineEditActions({
      getState: () => state,
      getLastRoutine: () => 'Push',
      setLastRoutine: () => {},
      setTab: (t) => {
        state.tab = t;
        tabs.push(t);
      },
      persist: async () => {},
      render: () => {},
      syncWorkoutRoutineNames: () => {},
      askConfirm: async () => true,
      toast: () => {},
    });

    await edits.removeRoutineDay('Push');
    expect(state.tab).toBe('Pull');
    expect(tabs.at(-1)).toBe('Pull');
    expect(state.sel.Push).toBeUndefined();
    expect(state.dayExtra?.Push).toBeUndefined();
    expect(state.ranges?.Push).toBeUndefined();
    expect(state.sel.home).toBe('Press de banca');

    // applyRoutineTemplateToState conserva sel.home (nombre de ejercicio) y redirige si la rutina activa desaparece
    applyRoutineTemplateToState(state, 'upperLower', () => 'Pull', () => {}, () => {}, undefined, (t) => {
      state.tab = t;
    });
    expect(state.sel.home).toBe('Press de banca');
    expect(state.tab).toBe('Torso A');

    // mergeExercises actualiza S.sel al nombre destino
    state.sel['Torso A'] = 'Press Banca';
    const cat = createCatalogMapActions({
      getState: () => state,
      persist: async () => {},
      toast: () => {},
      askConfirm: async () => true,
    });
    await cat.mergeExercises('Press Banca', 'Press de banca');
    expect(state.sel['Torso A']).toBe('Press de banca');
  });

  it('buildPhaseAnalytics calcula bloques de fase, delta de peso/cintura y progreso de fuerza', () => {
    const settings = sanitizeSettings({
      phases: [
        { name: 'Definición', start: '2026-10-01' },
        { name: 'Recomposición', start: '2026-11-01' },
      ],
    });
    const rows = [
      { id: 'r1', sessionId: 's1', ts: 1000, date: '2026-11-02', ref: 'name:Press de banca', day: 'Push', sets: [{ w: 80, r: 8 }] },
      { id: 'r2', sessionId: 's2', ts: 2000, date: '2026-11-16', ref: 'name:Press de banca', day: 'Push', sets: [{ w: 85, r: 8 }] },
    ];
    const measures = [
      { date: '2026-11-01', weight: 78.5, waist: 82.0 },
      { date: '2026-11-20', weight: 78.2, waist: 79.5 },
    ];
    const state = {
      tab: 'plan',
      strength: rows,
      cardio: [],
      measures,
      wellbeing: [],
      settings,
      analysis: analyze(rows, settings),
      sel: {},
      perimeter: 'waist' as const,
      muscleSel: 'Pecho',
    };

    const vm = buildPhaseAnalytics(state);
    expect(vm.blocks.map((b) => b.name)).toEqual(['Definición', 'Recomposición', 'Sin fase (90d)']);
    expect(vm.weightDeltaLabel).toBe('−0,3 kg');
    expect(vm.weightSubLabel).toBe('Cintura −2,5 cm');
    expect(vm.sessionsCount).toBe(2);
    expect(vm.avgStrengthPct).toBeGreaterThan(0);
  });

  it('removeRoutineDay elimina incluso la última rutina activa y redirige a Mis rutinas', async () => {
    const singleSettings = sanitizeSettings({
      ...DEFAULT_SETTINGS,
      routines: { Push: [{ name: 'Press de banca', sets: 3, reps: 8 }] },
    });
    const state: State = {
      tab: 'Push',
      strength: [],
      cardio: [],
      measures: [],
      wellbeing: [],
      settings: singleSettings,
      analysis: analyze([], singleSettings),
      sel: {},
      perimeter: 'waist',
      muscleSel: 'Pecho',
    };

    let lastRoutine = 'Push';
    const edits = createRoutineEditActions({
      getState: () => state,
      getLastRoutine: () => lastRoutine,
      setLastRoutine: (d) => { lastRoutine = d; },
      setTab: (t) => { state.tab = t; },
      persist: async () => {},
      render: () => {},
      syncWorkoutRoutineNames: () => {},
      askConfirm: async () => true,
      toast: () => {},
    });
    await edits.removeRoutineDay('Push');
    expect(Object.keys(state.settings.routines)).toEqual([]);
    expect(lastRoutine).toBe('');
    expect(state.tab).toBe('plan');
    expect(state.planTab).toBe('routines');

    state.planTab = undefined;
    expect(activeTabTitle(state)).toBe('Mis rutinas');
  });

  it('suaviza el semáforo de volumen en grupos accesorios mediante volumeRangeForMuscle y volumeCellStatus', () => {
    expect(volumeRangeForMuscle('Aductores', { min: 8, max: 20 })).toEqual({ min: 3, max: 14, isAccessory: true });
    expect(volumeRangeForMuscle('Gemelos', { min: 6, max: 16 })).toEqual({ min: 3, max: 14, isAccessory: true });
    expect(volumeRangeForMuscle('Abdomen', { min: 8, max: 20 })).toEqual({ min: 3, max: 14, isAccessory: true });
    expect(volumeRangeForMuscle('Pecho', { min: 8, max: 20 })).toEqual({ min: 8, max: 20, isAccessory: false });

    expect(volumeCellStatus(0, false, 8, 20, false)).toBe('empty');
    expect(volumeCellStatus(2, false, 3, 14, true)).toBe('neutral');
    expect(volumeCellStatus(2, true, 8, 20, false)).toBe('neutral');
    expect(volumeCellStatus(2, false, 8, 20, false)).toBe('low');
    expect(volumeCellStatus(10, false, 8, 20, false)).toBe('optimal');
    expect(volumeCellStatus(22, false, 8, 20, false)).toBe('high');
  });

  it('buildSessionDetail compara músculos contra lo planificado y openSessionsForRoutine filtra Constancia', () => {
    const settings = sanitizeSettings({
      routines: {
        Push: [
          { name: 'Press de banca', sets: 4, reps: 8 },
          { name: 'Press inclinado con mancuernas', sets: 5, reps: 10 },
        ],
      },
    });
    const strength = [
      {
        id: 'p1', sessionId: 'sess-prev', ts: Date.parse('2026-12-01T10:00:00Z'), date: '2026-12-01',
        ref: 'name:Press de banca', day: 'Push', sets: [{ w: 80, r: 8 }, { w: 80, r: 8 }, { w: 80, r: 8 }],
      },
      {
        id: 'p2', sessionId: 'sess-cur', ts: Date.parse('2026-12-08T10:00:00Z'), date: '2026-12-08',
        ref: 'name:Press de banca', day: 'Push', note: 'Muy buena salida',
        sets: [{ w: 82.5, r: 8 }, { w: 82.5, r: 8 }, { w: 82.5, r: 8 }],
      },
      {
        id: 'p3', sessionId: 'sess-cur', ts: Date.parse('2026-12-08T10:20:00Z'), date: '2026-12-08',
        ref: 'name:Curl de bíceps', day: 'Push', sets: [{ w: 14, r: 10 }],
      },
    ];
    const state: State = {
      tab: 'day',
      strength,
      cardio: [],
      measures: [],
      wellbeing: [],
      settings,
      analysis: analyze(strength, settings),
      sel: {},
      perimeter: 'waist',
      muscleSel: 'Pecho',
    };

    const detail = buildSessionDetail(state, 'sess-cur');
    expect(detail).not.toBeNull();
    expect(detail!.hasRoutinePlan).toBe(true);
    expect(detail!.prCount).toBe(1);
    expect(detail!.improvedCount).toBe(1);
    const pecho = detail!.muscles.find((m) => m.muscle === 'Pecho');
    const biceps = detail!.muscles.find((m) => m.muscle === 'Bíceps');
    expect(pecho?.effectiveSets).toBe(3);
    expect(pecho?.plannedSets).toBe(9);
    expect(biceps?.plannedSets).toBeUndefined();

    let navigatedTo = '';
    const analytics = createAnalyticsActions({
      getState: () => state,
      persist: async () => {},
      reload: async () => {},
      render: () => {},
      navigateTab: (t) => { navigatedTo = t; },
      queueSync: () => {},
      toast: () => {},
      askConfirm: async () => false,
    });
    analytics.openSessionsForRoutine('Push');
    expect(navigatedTo).toBe('adherence');
    expect(state.adherenceRoutineFilter).toBe('Push');
    expect(state.adherenceWeekFilter).toBeNull();
  });
});

describe('migración de dominio desde ui-a11y', () => {
  it('migra colores coral legacy en sanitizeSettings y routineColor', () => {
    const migrated = sanitizeSettings({
      routineMeta: { Push: { color: '#F43F5E', sub: 'Empuje' }, Custom: { color: '#ec4899' } },
    });
    expect(migrated.routineMeta?.Push?.color).toBe('#A855F7');
    expect(migrated.routineMeta?.Custom?.color).toBe('#A855F7');
    const legacySettings = { ...migrated, routineMeta: { Push: { color: '#F43F5E', sub: 'Empuje' } } };
    expect(routineColor('Push', legacySettings, 0)).toBe('#A855F7');
  });

  it('construye calendario mensual de adherencia, actualiza músculos del catálogo y configura exerciseChartConfig', async () => {
    const settings = sanitizeSettings({
      routineMeta: { Push: { color: '#F43F5E', sub: 'Empuje' } },
    });
    const strength = [
      { id: 's1', sessionId: 's1', ts: Date.parse('2026-11-14T12:00:00Z'), date: '2026-11-14', ref: 'name:Press de banca', day: 'Push', sets: [{ w: 80, r: 8 }] },
    ];
    const baseState: State = {
      tab: 'home',
      strength,
      cardio: [{ id: 'c1', ts: Date.parse('2026-11-14T14:00:00Z'), date: '2026-11-14', type: 1, distKm: 3.3, durMin: 20, avgHr: 142, kcal: 190 }],
      measures: [{ date: '2026-11-14', weight: 70.5 }],
      wellbeing: [],
      settings,
      analysis: analyze(strength, settings),
      sel: {},
      perimeter: 'arms',
      muscleSel: 'Pecho',
      ranges: {},
    };

    const bounds = { key: '3M' as const, label: '3M', from: '2026-08-20', to: '2026-11-19' };
    const cal3M = buildAdherenceCalendarData(baseState, bounds, ['2026-11-14']);
    expect(cal3M.months).toEqual(['2026-08', '2026-09', '2026-10', '2026-11']);
    expect(cal3M.byDate['2026-11-14']?.multi).toBe(true);
    expect(cal3M.byDate['2026-11-14']?.primaryColor).toBe(routineColor('Push', settings, 0));

    const novGrid = buildMonthGrid('2026-11', '2026-11-19', bounds, cal3M.byDate);
    expect(novGrid.some((c) => c.iso === '2026-11-14' && c.inMonth)).toBe(true);

    const mapActions = createCatalogMapActions({
      getState: () => baseState,
      persist: async () => {},
      askConfirm: async () => true,
      toast: () => {},
    });
    await mapActions.toggleSecondaryMuscle('Press de banca', 'Bíceps');
    expect(baseState.settings.muscles[norm('Press de banca')]).toEqual({ p: 'Pecho', s: ['Tríceps', 'Hombros', 'Bíceps'] });
    await mapActions.changePrimaryMuscle('Press de banca', 'Hombros');
    expect(baseState.settings.muscles[norm('Press de banca')]).toEqual({ p: 'Hombros', s: ['Tríceps', 'Bíceps'] });

    const chartCfg = exerciseChartConfig(
      [{ date: '2026-10-21', sets: [{ w: 25, r: 12 }, { w: 27.5, r: 6 }], top: 27.5, repsAtTop: 6, volume: 465, e1rm: 33, avgHr: 132, maxHr: 159 }],
      routineColor('Push', settings, 0),
    );
    expect(chartCfg.data.datasets.map((d) => d.label)).toEqual(['Peso máx (kg)', 'Kilos totales (kg)']);
    expect(chartCfg.data.datasets.map((d) => (d as { yAxisID?: string }).yAxisID)).toEqual(['y', 'y1']);
    const tipCb = (
      chartCfg.options?.plugins?.tooltip as {
        callbacks?: {
          label?: (c: { dataIndex: number; datasetIndex: number }) => string;
          afterBody?: (items: { dataIndex: number }[]) => string[];
        };
      }
    )?.callbacks;
    expect(tipCb?.label?.({ dataIndex: 0, datasetIndex: 0 })).toBe('Peso máx: 27,5 kg');
    expect(tipCb?.label?.({ dataIndex: 0, datasetIndex: 1 })).toBe('Kilos totales: 465 kg');
    const tipExtra = tipCb?.afterBody?.([{ dataIndex: 0 }]) ?? [];
    expect(tipExtra).toEqual(['Series: 25×12 · 27,5×6']);
    expect(tipExtra.join(' ')).not.toContain('e1RM');
    expect(tipExtra.join(' ')).not.toContain('FC media');
  });
});
