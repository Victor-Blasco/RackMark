import { h } from 'preact';
import renderToString from 'preact-render-to-string';
import { describe, expect, it } from 'vitest';
import { analyze, weeklyVolume } from '../src/lib/analysis';
import { parseBackup, sanitizeSettings } from '../src/lib/db';
import { importSamsungInWorker } from '../src/lib/samsung';
import {
  CATALOG_EXERCISES,
  DEFAULT_MUSCLES,
  DEFAULT_SETTINGS,
  norm,
} from '../src/lib/seed';
import { ToastBanner, SwUpdateBanner } from '../src/components/common/ToastBanner';
import { MobileHeader } from '../src/components/layout/MobileHeader';
import { MobileBottomNav } from '../src/components/layout/MobileNav';
import { Sidebar } from '../src/components/layout/Sidebar';
import { ExerciseModal } from '../src/components/modals/ExerciseModal';
import { ModalHost } from '../src/components/modals/ModalHost';
import { SessionDetailModal } from '../src/components/modals/SessionDetailModal';
import { WizardModal } from '../src/components/modals/WizardModal';
import { PlanCatalogList } from '../src/components/plan/PlanCatalogList';
import { PhaseAnalyticsPanel } from '../src/components/plan/PhaseAnalyticsPanel';
import { PlanSidebarWidgets } from '../src/components/plan/PlanSidebarWidgets';
import { DayMasterList } from '../src/components/day/DayMasterList';
import { DayRoutineHeader } from '../src/components/day/DayRoutineHeader';
import { DayRoutineOptionsMenu } from '../src/components/day/DayRoutineOptionsMenu';
import { ExercisePickerSheet } from '../src/components/workout/ExercisePickerSheet';
import { RestTimerBar } from '../src/components/workout/RestTimerBar';
import { fmtMMSS } from '../src/ui/restAudio';
import { createAnalyticsActions } from '../src/store/analyticsActions';
import { createCatalogMapActions } from '../src/store/catalogMapActions';
import { buildSessionDetail } from '../src/store/sessionDetailSelectors';
import { allExerciseNames, extractTargetWeight } from '../src/store/exerciseCatalog';
import { buildHomeExChartConfig } from '../src/store/homeChartConfigs';
import { buildPhaseAnalytics } from '../src/store/phaseSelectors';
import { buildDayRoutineViewModel } from '../src/store/daySelectors';
import { initLogDraft } from '../src/store/logSelectors';
import { isValidTab } from '../src/store/navigation';
import { createPlanActions } from '../src/store/planActions';
import { createPlanFilterActions } from '../src/store/planFilterActions';
import { createPlanModalActions } from '../src/store/planModalActions';
import { distributeWeeklyFreqs, getPlanCatalogData, plannedVolumeBreakdown, plannedWeeklyVolume, suggestPrimaryMuscle } from '../src/store/planSelectors';
import { createRoutineEditActions } from '../src/store/routineEditActions';
import { applyRoutineTemplateToState } from '../src/store/routineTemplate';
import { createWizardActions } from '../src/store/wizardActions';
import { volumeRangeForMuscle } from '../src/store/volumeSelectors';
import { makePplSettings } from './helpers/makeState';
import {
  createWizardDraft,
  daysActivityFactor,
  goalCalorieDelta,
  goalPhaseName,
  recommendTemplate,
} from '../src/store/wizardSelectors';
import { createWorkoutLaunchActions } from '../src/store/workoutLaunchActions';
import { initLiveWorkout } from '../src/store/workoutSelectors';
import {
  filterSelectionOptions,
  groupSelectionOptions,
  normalizeSelectionText,
  sortRecentSelectionOptions,
} from '../src/ui/selection';
import { routineNames, routineShort, todayIso, type State } from '../src/ui/shared';
import { AdherenceView } from '../src/views/AdherenceView';
import { CalcView } from '../src/views/CalcView';
import { DataView } from '../src/views/DataView';
import { DayRoutineView } from '../src/views/DayRoutineView';
import { HomeView } from '../src/views/HomeView';
import { LiveWorkoutView } from '../src/views/LiveWorkoutView';
import { LogWorkoutView } from '../src/views/LogWorkoutView';
import { PlanView } from '../src/views/PlanView';
import { SettingsView } from '../src/views/SettingsView';
import { VolumeView } from '../src/views/VolumeView';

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

  it('mantiene la zona de peligro plana y roja solo en borde y textos', () => {
    const html = renderToString(
      h(DataView, {
        state: {
          analysis: { unmapped: [] },
          strength: [],
          cardio: [],
          wellbeing: [],
          measures: [],
          user: null,
        } as unknown as State,
      }),
    );
    expect(html).toContain('border-coralRed/30');
    expect(html).toContain('text-coralRed');
    expect(html).not.toContain('bg-coralRed/5');
  });

  it('renderiza Modo Laboratorio en PlanView, modal de notas y cross-links sin card-itis', async () => {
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
    const recentDate = new Date(recentTs).toISOString().slice(0, 10);
    const strength = [
      { id: 's1', sessionId: 'ses1', ts: recentTs, date: recentDate, ref: 'name:Press Banca X', sets: [{ w: 80, r: 8 }] },
    ];
    const analysis = analyze(strength, settings);
    const state: State = {
      tab: 'plan',
      strength,
      cardio: [],
      measures: [{ date: recentDate, weight: 75, bf: 14 }],
      wellbeing: [],
      settings,
      analysis,
      sel: {},
      perimeter: 'waist',
      muscleSel: 'Pecho',
      planRoutine: 'Torso',
      activeModal: { type: 'note', exName: 'Press Banca X', value: 'Pausa 1s abajo' },
    };

    const planHtml = renderToString(h(PlanView, { state: { ...state, planTab: 'routines' } }));
    expect(planHtml).toContain('lg:grid-cols-12');
    expect(planHtml).toContain('Simulador de volumen semanal');
    expect(planHtml).toContain('+ Añadir ejercicio');
    expect(planHtml).not.toContain('Catálogo rápido');
    expect(planHtml).not.toContain('+ Añadir fila');

    const pickerHtml = renderToString(
      h(ModalHost, { state: { ...state, activeModal: { type: 'routineExercisePicker', routine: 'Torso' } } }),
    );
    expect(pickerHtml).toContain('id="add-routine-ex-modal"');
    expect(pickerHtml).toContain('id="planExSearch"');
    expect(pickerHtml).toContain('+ Añadir');
    expect(pickerHtml).toContain('Mostrar más');
    expect(getPlanCatalogData(state, { query: 'sentadilla', routine: 'Torso' }).items.some((i) => i.name === 'Sentadilla hack')).toBe(true);

    const exerciseMapHtml = renderToString(h(PlanView, { state: { ...state, tab: 'plan', planTab: 'exercises' } }));
    expect(exerciseMapHtml).toContain('min-w-0 space-y-3');
    expect(exerciseMapHtml).not.toContain('space-y-3 overflow-x-auto');

    const emptyCatalog = getPlanCatalogData(state, { query: 'zzzznoexiste', routine: 'Torso' });
    const emptySearchHtml = renderToString(
      h(PlanCatalogList, { items: emptyCatalog.items, targetRoutine: 'Torso', searchQuery: 'zzzznoexiste' }),
    );
    expect(emptySearchHtml).toContain('Sin resultados');

    const modalHtml = renderToString(h(ModalHost, { state }));
    expect(modalHtml).toContain('id="note-modal"');
    expect(modalHtml).toContain('id="f-note-modal"');
    expect(modalHtml).toContain('id="noteModalInput"');
    expect(modalHtml).toContain('Pausa 1s abajo');
    expect(modalHtml).not.toContain('backdrop-blur');

    const homeHtml = renderToString(h(HomeView, { state }));
    expect(homeHtml).not.toContain('role="button"');
    expect(homeHtml).toContain('Tu progreso por ejercicio');
    expect(homeHtml).toContain('Torso');
    expect(homeHtml).toContain('Press Banca X');

    const volHtml = renderToString(h(VolumeView, { state }));
    expect(volHtml).toContain('sticky left-0');
    expect(volHtml).toContain('overflow-x-auto');

    const adhHtml = renderToString(h(AdherenceView, { state }));
    expect(adhHtml).toContain('aria-label="Mes anterior"');
    expect(adhHtml).toContain('aria-label="Mes siguiente"');
    expect(adhHtml).toContain('grid-cols-7');

    const calcHtml = renderToString(h(CalcView, { state }));
    expect(calcHtml).toContain('divide-white/10');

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

  it('renderiza los 3 pasos del wizard y los accesos manuales en Inicio y Ajustes', async () => {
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

    const renderWizard = (wizardDraft: ReturnType<typeof createWizardDraft>) =>
      renderToString(
        h(WizardModal, {
          draft: wizardDraft,
          onboardingCompleted: Boolean(baseState.settings.onboardingCompleted),
          onPatch: () => {},
          onBack: () => {},
          onSubmitStep: () => {},
          onSkip: () => {},
        }),
      );

    const step1Html = renderToString(h(ModalHost, { state: { ...baseState, activeModal: { type: 'wizard', draft } } }));
    expect(step1Html).toContain('id="wizard-modal"');
    expect(step1Html).toContain('id="f-wizard"');
    expect(step1Html).toContain('Objetivo principal');
    expect(step1Html).toContain('aria-label="Objetivo principal"');
    expect(step1Html).toContain('Omitir');
    expect(step1Html).toContain('wizard-modal-in');
    expect(step1Html).not.toContain('backdrop-blur');

    const step2Html = renderWizard({ ...draft, step: 2, anim: 'next' });
    expect(step2Html).toContain('id="wizAge"');
    expect(step2Html).toContain('Más datos físicos (opcional)');
    expect(step2Html).toContain('← Anterior');
    expect(step2Html).toContain('wizard-step-next');
    expect(step2Html).toContain('wizard-bar-fill');

    const stepBackHtml = renderWizard({ ...draft, step: 1, anim: 'prev' });
    expect(stepBackHtml).toContain('wizard-step-prev');

    const stepStaticHtml = renderWizard({ ...draft, step: 2, anim: undefined });
    expect(stepStaticHtml).not.toContain('wizard-step-next');
    expect(stepStaticHtml).not.toContain('wizard-step-prev');

    const step3Html = renderWizard({ ...draft, step: 3, anim: undefined });
    expect(step3Html).toContain('Recomendada');
    expect(step3Html).toContain('aria-label="Plantilla de rutina"');
    expect(step3Html).toContain('Crear mi propia rutina más tarde');
    expect(step3Html).toContain('Preferencias de informes IA');
    expect(step3Html).toContain('aria-label="Tono del Coach IA"');

    const step3LaterHtml = renderWizard({ ...draft, step: 3, templateKey: 'none', anim: undefined });
    expect(step3LaterHtml).toContain('No se cargará ninguna plantilla');

    let savedState: State = {
      ...baseState,
      demoMode: true,
      activeModal: { type: 'wizard', draft: { ...draft, step: 3, templateKey: 'none' } },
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

    const homeHtml = renderToString(h(HomeView, { state: { ...baseState, measures: [] } }));
    expect(homeHtml).toContain('Configurar mi plan (1 min)');
    expect(homeHtml).toContain('Más formas de empezar');
    expect(homeHtml).toContain('Ver tutorial guiado');

    const settingsHtml = renderToString(h(SettingsView, { state: baseState }));
    expect(settingsHtml).toContain('Asistente inicial');
    expect(settingsHtml).toContain('Objetivo');
    expect(settingsHtml).toContain('Experiencia');
    expect(settingsHtml).toContain('Días / semana');
    expect(settingsHtml).toContain('aria-label="Sexo"');
    expect(settingsHtml).toContain('aria-label="Nivel de experiencia"');
    expect(settingsHtml).toContain('aria-label="Días por semana"');

    const onboardedHomeHtml = renderToString(
      h(HomeView, {
        state: {
          ...baseState,
          settings: { ...baseState.settings, onboardingCompleted: true },
        },
      }),
    );
    expect(onboardedHomeHtml).toContain('Plan configurado');
    expect(onboardedHomeHtml).toContain('Objetivo: Recomposición');
    expect(onboardedHomeHtml).toContain('3 días/sem');

    // Avance paso 1 -> paso 2 sin error, validación en paso 2 y avance a paso 3
    let navState: State = {
      ...baseState,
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
    if (navState.activeModal?.type === 'wizard') {
      expect(navState.activeModal.draft.step).toBe(3);
      expect(navState.activeModal.draft.error).toBeUndefined();
    }
  });

  it('corrige P0: todayIso local, extractTargetWeight sin falsos deltas, telemetría en initLogDraft y timer estable', () => {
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
    const runningHtml = renderToString(h(RestTimerBar, { restUntil: Date.now() + 65_000, targetRestSec: live.targetRestSec }));
    expect(runningHtml).toContain('data-rest-state="running"');
    expect(runningHtml).toContain('id="rest-timer-val"');
    expect(renderToString(h(RestTimerBar, { restUntil: Date.now() - 1000, targetRestSec: live.targetRestSec }))).toContain('data-rest-state="done"');
    expect(renderToString(h(RestTimerBar, { targetRestSec: live.targetRestSec }))).toBe('');

    const logHtml = renderToString(h(LogWorkoutView, { state: { ...state, logDraft: draft } }));
    expect(logHtml).not.toContain('id="rest-timer-bar"');
    expect(logHtml).toContain('aria-label="Descanso en segundos serie 1');
    expect(logHtml).toContain('Iniciar entreno en vivo');
    expect(logHtml).toContain('Peso (kg)');
    expect(logHtml).toContain('Reps');
    expect(logHtml).toContain('flex items-center gap-1.5');
    expect(logHtml).toContain('flex-1 min-w-0');
    expect(logHtml).toContain('min-h-[44px]');
    expect(logHtml).not.toContain('!min-h-[44px]');
    expect(logHtml).toContain('min-w-[40px]');
    expect(logHtml).toContain('Esfuerzo y desc.');
  });
});

describe('Bloque Usuario Final: Día 1, copy deportista y persistencia calc', () => {
  it('dirige el Día 1 a En vivo, muestra ejercicios planificados en Rutinas y abre selector si la rutina está vacía', () => {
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

    const homeHtml = renderToString(h(HomeView, { state: emptyState }));
    expect(homeHtml).toContain('+ Empezar entreno en vivo');
    expect(homeHtml).toContain('<span>Push</span>');

    const dayHtml = renderToString(h(DayRoutineView, { day: 'Push', state: emptyState }));
    expect(dayHtml).toContain('Press de banca');
    expect(dayHtml).toContain('Pendiente de estrenar');
    expect(dayHtml).toContain('Sin estrenar');
    expect(dayHtml).not.toContain('No hay ejercicios con datos para esta rutina');

    const liveEmpty = initLiveWorkout(emptyState, 'Vacía');
    expect(liveEmpty.pickerMode).toBe('add');

    const settingsHtml = renderToString(h(SettingsView, { state: emptyState }));
    expect(settingsHtml).not.toContain('VITE_RECAPTCHA_SITE_KEY');
    expect(settingsHtml).not.toContain('App Check');
    expect(settingsHtml).not.toContain('Firebase AI Logic');
    expect(settingsHtml).toContain('aria-label="Días por semana"');

    const calcHtml = renderToString(h(CalcView, { state: { ...emptyState, tab: 'calc' } }));
    expect(calcHtml).toContain('aria-label="Factor de actividad"');
    expect(calcHtml).toContain('aria-label="Fase energética"');
    expect(calcHtml).toContain('Estima el peso máximo que podrías mover a 1 repetición');

    const liveFirstTime = initLiveWorkout(emptyState, 'Push');
    const liveHtml = renderToString(h(LiveWorkoutView, { state: { ...emptyState, tab: 'workout', liveWorkout: liveFirstTime } }));
    expect(liveHtml).toContain('Primera vez: empieza con un peso cómodo');
    expect(liveHtml).toContain('Desc. real');

    const summaryModalHtml = renderToString(
      h(ModalHost, {
        state: {
          ...emptyState,
          activeModal: {
            type: 'workoutSummary',
            summary: {
              day: 'Push',
              durationMin: 42,
              exercises: 5,
              sets: 14,
              tonnageKg: 3250,
              prNames: ['Press horizontal en máquina'],
            },
          },
        },
      }),
    );
    expect(summaryModalHtml).toContain('id="workout-summary-modal"');
    expect(summaryModalHtml).toContain('¡Entreno completado!');
    expect(summaryModalHtml).toContain('Nuevas marcas personales (1)');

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
  it('separa Rutinas de Plan, centra Entrenar en 5 pestañas móviles y edita 1 rutina a la vez', async () => {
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

    // 1. MobileBottomNav: 5 pestañas en orden Resumen -> Rutinas -> Entrenar -> Plan -> Análisis, etiqueta fija "Rutinas"
    const navRoutineHtml = renderToString(
      h(MobileBottomNav, {
        state: { ...baseState, tab: 'Leg' },
        liveCount: 0,
        draftCount: 0,
        lastRoutine: 'Leg',
        lastAnalytics: 'body',
        onSelectTab: () => {},
      }),
    );
    expect(navRoutineHtml).toContain('grid-cols-4');
    expect(navRoutineHtml).not.toContain('Rutinas · Plan');
    expect(navRoutineHtml).not.toContain('>Plan</span>');
    expect(navRoutineHtml).toContain('>Rutinas</span>');
    const idxResumen = navRoutineHtml.indexOf('>Resumen</span>');
    const idxRutinas = navRoutineHtml.indexOf('>Rutinas</span>');
    const idxEntrenar = navRoutineHtml.indexOf('>Entrenar</span>');
    const idxAnalisis = navRoutineHtml.indexOf('>Análisis</span>');
    expect(idxResumen).toBeLessThan(idxRutinas);
    expect(idxRutinas).toBeLessThan(idxEntrenar);
    expect(idxEntrenar).toBeLessThan(idxAnalisis);
    expect(navRoutineHtml).toMatch(/aria-current="page"[^>]*bnav-item[^>]*bnav-item-on[^>]*>.*?>Rutinas<\/span>/s);

    const navPlanHtml = renderToString(
      h(MobileBottomNav, {
        state: { ...baseState, tab: 'plan' },
        liveCount: 0,
        draftCount: 0,
        lastRoutine: 'Push',
        lastAnalytics: 'body',
        onSelectTab: () => {},
      }),
    );
    expect(navPlanHtml).toMatch(/bnav-item[^>]*bnav-item-on[^>]*>.*?>Rutinas<\/span>/s);

    // 2. MobileHeader: rutinas + Planificar en Push/Fases y barra plana de 4 pestañas en Análisis (sin Fases ni ses./med.)
    const headPush = renderToString(
      h(MobileHeader, {
        state: { ...baseState, tab: 'Push' },
        unsynced: false,
        onSelectTab: () => {},
        onCloudLogin: () => {},
      }),
    );
    expect(headPush).toContain('aria-label="Rutinas"');
    expect(headPush).toContain('Planificar');
    expect(headPush).not.toContain('18 ses.');
    expect(headPush).not.toContain('12 med.');

    const headPlan = renderToString(
      h(MobileHeader, {
        state: { ...baseState, tab: 'plan', planTab: 'phases' },
        unsynced: false,
        onSelectTab: () => {},
        onSelectPlanTab: () => {},
        onCloudLogin: () => {},
      }),
    );
    expect(headPlan).toContain('aria-label="Rutinas"');
    expect(headPlan).toContain('Planificar');

    const headAnalytics = renderToString(
      h(MobileHeader, {
        state: { ...baseState, tab: 'adherence' },
        unsynced: false,
        onSelectTab: () => {},
        onCloudLogin: () => {},
      }),
    );
    expect(headAnalytics).toContain('aria-label="Vistas de análisis"');
    expect(headAnalytics).toContain('grid-cols-4');
    expect(headAnalytics).toContain('Constancia');
    expect(headAnalytics).toContain('Volumen');
    expect(headAnalytics).toContain('Cuerpo');
    expect(headAnalytics).toContain('Calc.');
    expect(headAnalytics).not.toContain('Fases');

    const navPhasesHtml = renderToString(
      h(MobileBottomNav, {
        state: { ...baseState, tab: 'phases' },
        liveCount: 0,
        draftCount: 0,
        lastRoutine: 'Push',
        lastAnalytics: 'body',
        onSelectTab: () => {},
      }),
    );
    expect(navPhasesHtml).toMatch(/bnav-item[^>]*bnav-item-on[^>]*>.*?>Rutinas<\/span>/s);

    const navCatalogHtml = renderToString(
      h(MobileBottomNav, {
        state: { ...baseState, tab: 'plan', planTab: 'exercises' },
        liveCount: 0,
        draftCount: 0,
        lastRoutine: 'Push',
        lastAnalytics: 'body',
        onSelectTab: () => {},
      }),
    );
    expect(navCatalogHtml).toMatch(/bnav-item[^>]*bnav-item-on[^>]*>.*?>Rutinas<\/span>/s);

    const headWorkout = renderToString(
      h(MobileHeader, {
        state: {
          ...baseState,
          tab: 'workout',
          liveWorkout: { day: 'Push', date: '2026-11-28', startedAt: Date.now(), curIdx: 0, exercises: [], targetRestSec: 90 },
        },
        unsynced: false,
        onSelectTab: () => {},
        onCloudLogin: () => {},
      }),
    );
    expect(headWorkout).toContain('Entreno en vivo');
    expect(headWorkout).not.toContain('Modo de entrenamiento');
    expect(headWorkout).not.toContain('Registrar hecho');

    const navRestHome = renderToString(
      h(MobileBottomNav, {
        state: { ...baseState, tab: 'home' },
        liveCount: 1,
        draftCount: 0,
        lastRoutine: 'Push',
        lastAnalytics: 'body',
        restUntil: Date.now() + 75_000,
        targetRestSec: 90,
        onSelectTab: () => {},
      }),
    );
    expect(navRestHome).toContain('1:15');

    const navRestPaused = renderToString(
      h(MobileBottomNav, {
        state: { ...baseState, tab: 'home' },
        liveCount: 1,
        draftCount: 0,
        lastRoutine: 'Push',
        lastAnalytics: 'body',
        restPausedRemSec: 45,
        targetRestSec: 90,
        onSelectTab: () => {},
      }),
    );
    expect(navRestPaused).toContain('0:45');
    expect(navRestPaused).toContain('bg-amberGold');

    const navRestInWorkout = renderToString(
      h(MobileBottomNav, {
        state: { ...baseState, tab: 'workout' },
        liveCount: 1,
        draftCount: 0,
        lastRoutine: 'Push',
        lastAnalytics: 'body',
        restUntil: Date.now() + 75_000,
        targetRestSec: 90,
        onSelectTab: () => {},
      }),
    );
    expect(navRestInWorkout).not.toContain('1:15');

    // 3. Sidebar: rutinas + "+ Nueva rutina" y herramientas (Catálogo y Fases) sin duplicar Editor de rutinas
    const sideHtml = renderToString(
      h(Sidebar, {
        state: { ...baseState, tab: 'plan', planTab: 'phases' },
        liveCount: 0,
        draftCount: 0,
        unsynced: false,
        onSelectTab: () => {},
        onSelectPlanTab: () => {},
        onNewRoutine: () => {},
        onCloudLogin: () => {},
      }),
    );
    expect(sideHtml).not.toContain('Plan y rutinas');
    expect(sideHtml).not.toContain('Editor de rutinas');
    expect(sideHtml).toContain('Nueva rutina');
    expect(sideHtml).toContain('Ejercicios');
    expect(sideHtml).toContain('>Fases<');
    expect(sideHtml).toMatch(/aria-current="page"[^>]*>.*?Fases/s);

    // 4. PlanView: muestra solo la rutina activa en routines, Plantillas desplegable y fases en planTab: 'phases'
    const planPush = renderToString(h(PlanView, { state: { ...baseState, tab: 'plan', planTab: 'routines', planRoutine: 'Push' } }));
    expect(planPush).toContain('aria-label="Rutina a editar"');
    expect(planPush).toContain('aria-controls="plan-templates-panel"');
    expect(planPush).toContain('id="plan-routine-push"');
    expect(planPush).not.toContain('id="plan-routine-pull"');
    expect(planPush).not.toContain('id="f-phase"');

    const planPull = renderToString(h(PlanView, { state: { ...baseState, tab: 'plan', planTab: 'routines', planRoutine: 'Pull' } }));
    expect(planPull).toContain('id="plan-routine-pull"');
    expect(planPull).not.toContain('id="plan-routine-push"');

    const planPhases = renderToString(h(PlanView, { state: { ...baseState, tab: 'plan', planTab: 'phases' } }));
    expect(planPhases).toContain('id="f-phase"');
    expect(planPhases).toContain('Fases nutricionales y de entrenamiento');

    // 5. Acciones del store: setPlanRoutine, openPlanTab, openRoutineInPlan y consistencia tras plantilla/creación/borrado
    let navTab = 'home';
    let lastRoutine = 'Push';
    const filter = createPlanFilterActions(() => baseState, () => {}, (t) => { navTab = t; });
    filter.setPlanRoutine('Leg');
    expect(baseState.planRoutine).toBe('Leg');

    filter.openPlanTab('phases');
    expect(navTab).toBe('plan');
    expect(baseState.planTab).toBe('phases');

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

  it('unifica añadir ejercicio en modal con búsqueda NFD multi-músculo y retira catálogo rápido', () => {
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

    // 1. PlanView solo muestra un botón "+ Añadir ejercicio" y "Simulador de volumen semanal" sin "Catálogo rápido"
    const planHtml = renderToString(h(PlanView, { state: { ...state, planTab: 'routines' } }));
    expect(planHtml).toContain('+ Añadir ejercicio');
    expect(planHtml).not.toContain('+ Añadir fila');
    expect(planHtml).not.toContain('> + Crear ejercicio<');
    expect(planHtml).not.toContain('+ Crear ejercicio');
    expect(planHtml).not.toContain('Catálogo rápido');
    expect(planHtml).toContain('Simulador de volumen semanal');

    // 2. Búsqueda sin tildes/mayúsculas y filtro multi-músculo priorizando primarios
    const noAccents = getPlanCatalogData(state, { query: 'BICEPS' });
    expect(noAccents.items.some((i) => i.name.includes('bíceps'))).toBe(true);

    const multi = getPlanCatalogData(state, { muscles: ['Pecho', 'Tríceps'] });
    expect(multi.items.length).toBeGreaterThan(0);
    expect(multi.items.every((i) => ['Pecho', 'Tríceps'].includes(i.primary ?? '') || i.secondary.some((s) => s === 'Pecho' || s === 'Tríceps'))).toBe(true);
    expect(['Pecho', 'Tríceps']).toContain(multi.items[0]?.primary);

    // 3. ModalHost renderiza AddRoutineExerciseModal completo con "En rutina" y nota de crear ejercicio
    const pickerHtml = renderToString(
      h(ModalHost, { state: { ...state, activeModal: { type: 'routineExercisePicker', routine: 'Push' } } }),
    );
    expect(pickerHtml).toContain('id="add-routine-ex-modal"');
    expect(pickerHtml).toContain('Añadir ejercicio a Push');
    expect(pickerHtml).toContain('id="planExSearch"');
    expect(pickerHtml).toContain('id="planCatalogCount" aria-live="polite"');
    expect(pickerHtml).toContain('aria-label="Filtrar por grupos musculares"');
    expect(pickerHtml).toContain('Añadido');
    expect(pickerHtml).toContain('Quitar');
    expect(pickerHtml).toContain('¿No encuentras el ejercicio?');
    expect(pickerHtml).toContain('+ Crear ejercicio');
    expect(pickerHtml).not.toMatch(/class="[^"]*\b(?:btn|btn-primary|inp|inp-stepper|tab)\b[^"]*!/);

    // 4. ExerciseModal pre-rellena initialName heredado desde el buscador
    const createHtml = renderToString(
      h(ModalHost, { state: { ...state, activeModal: { type: 'exercise', routine: 'Push', initialName: 'Remo Gironda' } } }),
    );
    expect(createHtml).toContain('id="newExName"');
    expect(createHtml).toContain('value="Remo Gironda"');

    // 5. Acciones openRoutineExercisePicker y openExerciseModal({ initialName })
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

  it('bloque 1: preserva RIR, evita duplicados, valida modales inline, avisa en borrado activo y eleva ToastBanner', async () => {
    // 1. ToastBanner z-[60] y SwUpdateBanner z-[55]
    const toastHtml = renderToString(h(ToastBanner, { message: 'Ok' }));
    const swHtml = renderToString(h(SwUpdateBanner, { visible: true, onDismiss: () => {}, onReload: () => {} }));
    expect(toastHtml).toContain('z-[60]');
    expect(swHtml).toContain('z-40');

    // 2. WizardModal muestra error inline role="alert" cuando draft.error está presente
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

    const wizErrHtml = renderToString(
      h(WizardModal, {
        draft: { ...createWizardDraft(state), error: 'Introduce una edad válida (12–110 años).' },
        onPatch: () => {},
        onBack: () => {},
        onSubmitStep: () => {},
        onSkip: () => {},
      }),
    );
    expect(wizErrHtml).toContain('role="alert"');
    expect(wizErrHtml).toContain('Introduce una edad válida');

    // 3. RoutineEdit: impedir duplicados + quitar por nombre + aviso en confirmación si hay entreno activo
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

    // 4. saveRoutineModal / saveExerciseModal validan inline y renombra settings ANTES de setTab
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

  it('reemplaza selectores 50+ nativos por modal buscador NFD y enriquece ExercisePickerSheet', () => {
    const settings = makePplSettings();
    const strength = [
      { id: 's1', sessionId: 's1', ts: 1000, date: todayIso(), ref: 'name:Press de banca', day: 'Push', sets: [{ w: 80, r: 8, done: true }] },
    ];
    const base: State = {
      tab: 'plan',
      planTab: 'routines',
      planRoutine: 'Push',
      strength,
      cardio: [],
      measures: [{ date: todayIso(), weight: 75, bf: 15 }],
      wellbeing: [],
      settings,
      analysis: analyze(strength, settings),
      sel: {},
      perimeter: 'arms',
      muscleSel: 'Pecho',
    };

    // 1. PlanRoutinesTab ya no usa <select> por fila sino botón hacia modal buscador
    const planHtml = renderToString(h(PlanView, { state: base }));
    expect(planHtml).not.toContain('<select');
    expect(planHtml).toContain('Cambiar ejercicio 1 de Push');
    expect(planHtml).toContain('sr-only lg:not-sr-only lg:block');

    const replaceModalHtml = renderToString(
      h(ModalHost, { state: { ...base, activeModal: { type: 'routineExercisePicker', routine: 'Push', replaceRowIdx: 0 } } }),
    );
    expect(replaceModalHtml).toContain('Cambiar ejercicio en Push');
    expect(replaceModalHtml).toContain('Elegir');

    // 2. Registrar hecho reemplaza <select id="logAddSelect"> y añadir rápido por botón único + Añadir ejercicio
    const logHtml = renderToString(
      h(LogWorkoutView, { state: { ...base, tab: 'log', logDraft: initLogDraft(base, 'Push', todayIso()) } }),
    );
    expect(logHtml).not.toContain('id="logAddSelect"');
    expect(logHtml).not.toContain('id="logNewExName"');
    expect(logHtml).toContain('+ Añadir ejercicio');

    const logModalHtml = renderToString(
      h(ModalHost, {
        state: {
          ...base,
          logDraft: initLogDraft(base, 'Push', todayIso()),
          activeModal: { type: 'logExercisePicker' },
        },
      }),
    );
    expect(logModalHtml).toContain('Añadir ejercicio a la sesión');

    // 3. ExercisePickerSheet filtra por músculo, incluye combobox ARIA, aria-activedescendant y estado vacío con consulta exacta
    const sheetByMuscle = renderToString(
      h(ExercisePickerSheet, {
        mode: 'swap',
        currentExName: 'Sentadilla',
        available: ['Press de banca', 'Jalones al pecho'],
        quickSuggestions: ['Press de banca'],
        settings,
        query: 'pecho',
        onQueryChange: () => {},
        onPick: () => {},
        onClose: () => {},
      }),
    );
    expect(sheetByMuscle).toContain('role="combobox"');
    expect(sheetByMuscle).toContain('aria-activedescendant="live-pick-opt-0"');
    expect(sheetByMuscle).toContain('id="live-pick-opt-0"');
    expect(sheetByMuscle).toContain('Press de banca');
    expect(sheetByMuscle).toContain('· Pecho');

    const sheetEmpty = renderToString(
      h(ExercisePickerSheet, {
        mode: 'add',
        available: ['Press de banca'],
        quickSuggestions: [],
        settings,
        query: 'xyz999',
        onQueryChange: () => {},
        onPick: () => {},
        onClose: () => {},
      }),
    );
    expect(sheetEmpty).toContain('Sin ejercicios que coincidan con «xyz999».');
  });

  it('PlanRoutinesTab usa filas planas ultra compactas con músculo, cabecera aligerada y FLIP', () => {
    const settings = sanitizeSettings({
      ...DEFAULT_SETTINGS,
      routines: {
        Push: [{ name: 'Press de banca', sets: 3, reps: 8 }],
      },
    });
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

    const html = renderToString(h(PlanView, { state }));
    expect(html).toContain('hidden sm:block text-xs text-gray-400');
    expect(html).toContain('<button type="button" class="btn-sm"><span class="sm:hidden">+ Nueva</span>');
    expect(html).toContain('<button type="button" class="btn-primary-sm w-full sm:w-auto">+ Añadir ejercicio</button>');
    expect(html).toContain('class="divide-y divide-white/10"');
    expect(html).not.toContain('bg-white/[0.02]');
    expect(html).toContain('hidden sm:inline-flex icon-btn rounded-md');
    expect(html).toContain('data-sort-key="Push:Press de banca#1"');
    expect(html).toContain('>ser</span>');
    expect(html).toContain('>reps</span>');
    expect(html).toContain('Pecho');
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
    expect(allExerciseNames(state)).not.toContain('Hip thrust');

    // Render SSR muestra el botón Restaurar predeterminados con su contador
    const tabHtml = renderToString(h(PlanView, { state }));
    expect(tabHtml).toContain('Restaurar predeterminados (2)');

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

  it('PlanExercisesTab usa modal buscador mergeExercisePicker reciclado en lugar de selects largos', () => {
    const settings = sanitizeSettings({});
    const state: State = {
      tab: 'plan',
      planTab: 'exercises',
      strength: [],
      cardio: [],
      measures: [],
      wellbeing: [],
      settings,
      analysis: analyze([], settings),
      sel: {},
      mergeFrom: 'Sóleo Sentado',
      perimeter: 'arms',
      muscleSel: 'Pecho',
    };

    const planExHtml = renderToString(h(PlanView, { state }));
    expect(planExHtml).toContain('id="mergeFrom"');
    expect(planExHtml).toContain('id="mergeTo"');
    expect(planExHtml).toContain('Sóleo Sentado');
    expect(planExHtml).not.toContain('<select id="mergeFrom"');
    expect(planExHtml).not.toContain('<select id="mergeTo"');

    const modalHtml = renderToString(
      h(ModalHost, { state: { ...state, activeModal: { type: 'mergeExercisePicker', slot: 'to' } } }),
    );
    expect(modalHtml).toContain('Elegir ejercicio destino');
    expect(modalHtml).toContain('id="planExSearch"');
    expect(modalHtml).toContain('Mostrar más');
    expect(modalHtml).not.toContain('Sóleo Sentado');
  });

  it('Bloque 5 Opción B: edición inline, Organizar/Ver volumen en Rutinas y menú de 4 destinos sin Plan', () => {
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

    const dayHtml = renderToString(h(DayRoutineView, { day: 'Push', state }));
    expect(dayHtml).toContain('Opciones de rutina Push');
    expect(dayHtml).not.toContain('Ver volumen');
    expect(dayHtml).toContain('Editar Press de banca en la rutina');
    expect(dayHtml).toContain('3×8');

    const editMasterHtml = renderToString(
      h(DayMasterList, {
        day: 'Push',
        exercises: vm.visibleList,
        routineRows: settings.routines.Push,
        desktopCur: vm.desktopCur,
        mobileCur: vm.mobileCur,
        desktopEx: vm.desktopEx,
        desktopChartCfg: vm.desktopChartCfg,
        mobileChartCfg: vm.mobileChartCfg,
        rangeLabel: vm.rangeLabel,
        userNotes: {},
        aiFor: vm.aiFor,
        onSelectEx: () => {},
        onStartWorkout: () => {},
        onEditNote: () => {},
        onEditRoutineEx: () => {},
      }),
    );
    expect(editMasterHtml).toContain('Editar Press de banca en la rutina');

    const menuHtml = renderToString(
      h(DayRoutineOptionsMenu, {
        day: 'Push',
        tplOpen: false,
        simOpen: false,
        onAddExercise: () => {},
        onToggleTemplates: () => {},
        onNewRoutine: () => {},
        onEditRoutine: () => {},
        onToggleSim: () => {},
        onOpenCatalog: () => {},
        onDeleteRoutine: () => {},
      }),
    );
    expect(menuHtml).toContain('Opciones de rutina Push');

    const simInlineHtml = renderToString(h(PlanSidebarWidgets, { state, inline: true }));
    expect(simInlineHtml).toContain('Simulador de volumen semanal');
    expect(simInlineHtml).not.toContain('<aside');
  });

  it('soporta frecuencia semanal por rutina, desglose, aviso sin músculo, Espalda en RDL y ExerciseModal sin Pecho por defecto', async () => {
    expect(DEFAULT_MUSCLES[norm('Peso muerto rumano')]?.s).toContain('Espalda');
    expect(DEFAULT_MUSCLES[norm('RDL')]?.s).toContain('Espalda');

    expect(suggestPrimaryMuscle('Remo en polea gironda')).toBe('Espalda');
    expect(suggestPrimaryMuscle('Curl femoral tumbado')).toBe('Isquios');
    expect(suggestPrimaryMuscle('Ejercicio raro XYZ')).toBeUndefined();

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

    const simHtml = renderToString(h(PlanSidebarWidgets, { state, inline: true }));
    expect(simHtml).toContain('3 d/sem');
    expect(simHtml).toContain('Reducir frecuencia semanal de Pull');
    expect(simHtml).toContain('Aumentar frecuencia semanal de Pull');
    expect(simHtml).toContain('1 ejercicio sin músculo (Remo fantasma)');
    expect(simHtml).toContain('Asignar músculo');

    // Actions: changeRoutineFreq con clamp 0..7 y limpieza al volver a 1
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

    // ExerciseModal no preselecciona Pecho cuando no hay initialName
    const emptyExModal = renderToString(
      h(ExerciseModal, { routines: ['Push', 'Pull'], onSave: () => undefined, onClose: () => {} }),
    );
    expect(emptyExModal).toMatch(/<option[^>]*selected[^>]*>Selecciona músculo…<\/option>/);
    expect(emptyExModal).not.toMatch(/value="Pecho"[^>]*selected|selected[^>]*value="Pecho"/);

    // ExerciseModal sugiere Espalda cuando initialName contiene "Remo"
    const rowExModal = renderToString(
      h(ExerciseModal, { routines: ['Push', 'Pull'], initialName: 'Remo gironda', onSave: () => undefined, onClose: () => {} }),
    );
    expect(rowExModal).toMatch(/value="Espalda"[^>]*selected|selected[^>]*value="Espalda"/);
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
    const mismatchHtml = renderToString(h(PlanSidebarWidgets, { state, inline: true }));
    expect(mismatchHtml).toContain('3/5 d/sem');
    expect(mismatchHtml).toContain('Repartir 5 d/sem');
    expect(mismatchHtml).toContain('Usar 3 en perfil');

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

    const pushHeaderHtml = renderToString(h(DayRoutineView, { day: 'Push', state: { ...state, dayExtra: { Push: true } } }));
    expect(pushHeaderHtml).toContain('Fuera de rutina');
    expect(pushHeaderHtml).toContain('+ Añadir');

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

  it('buildPhaseAnalytics y PhaseAnalyticsPanel calculan fases, calendario lowkey y 4 KPIs neutros', () => {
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

    const html = renderToString(h(PhaseAnalyticsPanel, { state }));
    expect(html).toContain('>Fases<');
    expect(html).toContain('Peso y cintura');
    expect(html).toContain('Constancia');
    expect(html).toContain('Volumen semanal');
    expect(html).toContain('Fuerza en la etapa');
    expect(html).toContain('Definición');
    expect(html).toContain('Recomposición');
    expect(html).toContain('h-9 w-9 items-center justify-center rounded-full');
    expect(html).toContain('rounded-l-full');
    expect(html).toContain('text-gray-400/50');
    expect(html).not.toContain('decoration-electricBlue underline-offset-2');
  });

  it('permite crear rutinas desde móvil y eliminar incluso la última rutina activa', async () => {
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

    // 1. MobileHeader muestra botón Nueva rutina y PlanRoutinesTab permite borrar con 1 rutina
    const headerHtml = renderToString(
      h(MobileHeader, {
        state,
        unsynced: false,
        onSelectTab: () => {},
        onNewRoutine: () => {},
        onCloudLogin: () => {},
      }),
    );
    expect(headerHtml).toContain('aria-label="Nueva rutina"');
    const planSingleHtml = renderToString(h(PlanView, { state: { ...state, tab: 'plan', planTab: 'routines' } }));
    expect(planSingleHtml).toContain('aria-label="Eliminar rutina Push"');
    expect(planSingleHtml).not.toContain('aria-label="Eliminar rutina Push" disabled');

    // 2. removeRoutineDay borra la única rutina y redirige a Planificación > Mis rutinas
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

    // 3. Con 0 rutinas, PlanView abre Mis rutinas por defecto y RoutineDayPicker ofrece Crear mi primera rutina
    state.planTab = undefined;
    const emptyPlanHtml = renderToString(h(PlanView, { state }));
    expect(emptyPlanHtml).toContain('Todavía no tienes rutinas creadas');
  });

  it('suaviza el semáforo de volumen en grupos accesorios (Aductores, Gemelos, Abdomen)', () => {
    expect(volumeRangeForMuscle('Aductores', { min: 8, max: 20 })).toEqual({ min: 3, max: 14, isAccessory: true });
    expect(volumeRangeForMuscle('Gemelos', { min: 6, max: 16 })).toEqual({ min: 3, max: 14, isAccessory: true });
    expect(volumeRangeForMuscle('Abdomen', { min: 8, max: 20 })).toEqual({ min: 3, max: 14, isAccessory: true });
    expect(volumeRangeForMuscle('Pecho', { min: 8, max: 20 })).toEqual({ min: 8, max: 20, isAccessory: false });

    const settings = makePplSettings();
    const pastIso = '2026-11-16';
    const strength = [
      { id: 'v1', sessionId: 'sv1', ts: 1000, date: pastIso, ref: 'name:Aductores en máquina', day: 'Leg', sets: [{ w: 50, r: 12 }, { w: 50, r: 12 }] },
      { id: 'v2', sessionId: 'sv1', ts: 2000, date: pastIso, ref: 'name:Press de banca', day: 'Push', sets: [{ w: 80, r: 8 }, { w: 80, r: 8 }] },
    ];
    const state: State = {
      tab: 'volume',
      strength,
      cardio: [],
      measures: [],
      wellbeing: [],
      settings,
      analysis: analyze(strength, settings),
      sel: {},
      perimeter: 'waist',
      muscleSel: 'Pecho',
      ranges: { volume: 'Todo' },
    };
    const volHtml = renderToString(h(VolumeView, { state }));
    expect(volHtml).toContain('En grupos accesorios (Aductores, Gemelos y Abdomen)');
    // Aductores con 2 series en semana pasada NO muestra texto rojo ni etiqueta sr-only (bajo)
    const addRow = volHtml.slice(volHtml.indexOf('>Aductores<'), volHtml.indexOf('</tr>', volHtml.indexOf('>Aductores<')));
    expect(addRow).toContain('text-gray-300');
    expect(addRow).not.toContain('text-coralRed');
    expect(addRow).not.toContain('(bajo)');
    // Pecho con 2 series en semana pasada sí mantiene coralRed
    const chestRow = volHtml.slice(volHtml.indexOf('>Pecho<'), volHtml.indexOf('</tr>', volHtml.indexOf('>Pecho<')));
    expect(chestRow).toContain('text-coralRed');
  });

  it('SessionDetailModal compara músculos contra lo planificado en la rutina, muestra progreso y DayRoutineHeader enlaza última sesión y Constancia filtrada', () => {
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

    const modalHtml = renderToString(
      h(SessionDetailModal, { detail, onEditSession: () => {}, onClose: () => {} }),
    );
    expect(modalHtml).toContain('>3</strong> / 9 series ef.');
    expect(modalHtml).toContain('width:33%');
    expect(modalHtml).toContain('1 PR');
    expect(modalHtml).toContain('+2,5 kg');
    expect(modalHtml).toContain('Nota: Muy buena salida');
    expect(modalHtml).toContain('· extra');

    // Accesos en DayRoutineHeader y filtro al saltar a Constancia
    const hdrHtml = renderToString(
      h(DayRoutineHeader, {
        day: 'Push',
        dayColor: '#A855F7',
        sessCount: 2,
        lastSess: { id: 'sess-cur', date: '2026-12-08', sets: 4 },
        bounds: { key: '3M', from: null, to: null, label: '3 meses' },
        hasFilter: false,
        unmappedCount: 0,
        tplOpen: false,
        simOpen: false,
        showingExtra: false,
        primaryCount: 2,
        extraCount: 0,
        onInspectLastSession: () => {},
        onOpenAllSessions: () => {},
        onOpenUnmapped: () => {},
        onAddExercise: () => {},
        onToggleTemplates: () => {},
        onNewRoutine: () => {},
        onEditRoutine: () => {},
        onToggleSim: () => {},
        onOpenCatalog: () => {},
        onDeleteRoutine: () => {},
        onOpenLog: () => {},
        onStartWorkout: () => {},
        onSetScope: () => {},
        onSelectRange: () => {},
        onChangeFrom: () => {},
        onChangeTo: () => {},
      }),
    );
    expect(hdrHtml).toContain('Ver todas →');
    expect(hdrHtml).toContain('Ver resumen →');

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
