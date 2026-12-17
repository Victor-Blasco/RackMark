import 'fake-indexeddb/auto';
import { h } from 'preact';
import renderToString from 'preact-render-to-string';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppTourOverlay } from '../src/components/modals/AppTourOverlay';
import { TourPromptModal } from '../src/components/modals/TourPromptModal';
import { loadSettings, wipeAll } from '../src/lib/db';
import { DEFAULT_SETTINGS } from '../src/lib/seed';
import { activeTabTitle, PLAN_TABS } from '../src/store/navigation';
import { createTourActions } from '../src/store/tourActions';
import {
  buildTourDemoLiveWorkout,
  hasSeenTour,
  TOUR_STEPS,
  TOUR_STORAGE_KEY,
} from '../src/store/tourSteps';
import { createWizardActions } from '../src/store/wizardActions';
import { createWizardDraft } from '../src/store/wizardSelectors';
import { initLiveWorkout } from '../src/store/workoutSelectors';
import { AdherenceView } from '../src/views/AdherenceView';
import { BodyView } from '../src/views/BodyView';
import { DataView } from '../src/views/DataView';
import { DayRoutineView } from '../src/views/DayRoutineView';
import { HomeView } from '../src/views/HomeView';
import { LiveWorkoutView } from '../src/views/LiveWorkoutView';
import { PlanView } from '../src/views/PlanView';
import { SettingsView } from '../src/views/SettingsView';
import { VolumeView } from '../src/views/VolumeView';
import { makeTestState } from './helpers/makeState';

function stubMemoryStorage(): Map<string, string> {
  const store = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => {
      store.set(k, String(v));
    },
    removeItem: (k: string) => {
      store.delete(k);
    },
  });
  return store;
}

describe('Tutorial guiado interactivo (tour)', () => {
  beforeEach(() => {
    stubMemoryStorage();
  });

  afterEach(async () => {
    vi.unstubAllGlobals();
    await wipeAll();
  });

  it('recorre los 10 pasos, activa entreno demo temporal en paso 4, fija planTab en paso 7 y restaura todo al cerrar', () => {
    const initialLive = initLiveWorkout(makeTestState(), 'Push');
    const state = makeTestState({
      tab: 'settings',
      planTab: 'phases',
      liveWorkout: initialLive,
      activeModal: { type: 'tourPrompt' },
    });
    const tabs: string[] = [];
    const toasts: string[] = [];

    const tour = createTourActions({
      getState: () => state,
      setTab: (tab) => {
        state.tab = tab;
        tabs.push(tab);
      },
      render: () => {},
      toast: (msg) => toasts.push(msg),
    });

    tour.start();
    expect(TOUR_STEPS).toHaveLength(10);
    expect(state.activeModal).toBeNull();
    expect(state.tour?.stepIdx).toBe(0);
    expect(state.tour?.returnTab).toBe('settings');
    expect(state.liveWorkout).toBeUndefined();
    expect(state.tab).toBe('home');

    tour.prev();
    expect(state.tour?.stepIdx).toBe(0);

    // Avanzar paso 1 -> 2 -> 3 -> 4 (demoLive)
    tour.next();
    expect(state.tour?.stepIdx).toBe(1);
    expect(state.tab).toBe('workout');
    expect(state.liveWorkout).toBeUndefined();

    tour.next();
    expect(state.tour?.stepIdx).toBe(2);
    expect(state.tab).toBe('workout');
    expect(state.liveWorkout).toBeUndefined();

    tour.next();
    expect(state.tour?.stepIdx).toBe(3);
    expect(state.tab).toBe('workout');
    expect(state.liveWorkout).toBeDefined();
    expect(state.liveWorkout?.exercises.length).toBeGreaterThan(0);

    // Paso 5 y 6 (rutina + editar ejercicios) limpian el demoLive temporal
    tour.next();
    expect(state.tour?.stepIdx).toBe(4);
    expect(state.liveWorkout).toBeUndefined();

    tour.next();
    expect(state.tour?.stepIdx).toBe(5);
    expect(state.liveWorkout).toBeUndefined();

    // Paso 7 (catálogo) activa planTab = 'exercises'
    tour.next();
    expect(state.tour?.stepIdx).toBe(6);
    expect(state.tab).toBe('plan');
    expect(state.planTab).toBe('exercises');

    // Avanzar hasta paso 10
    for (let i = 7; i < TOUR_STEPS.length; i += 1) {
      tour.next();
      expect(state.tour?.stepIdx).toBe(i);
    }

    const firstRoutine = Object.keys(state.settings.routines)[0];
    expect(tabs).toEqual([
      'home',
      'workout',
      'workout',
      'workout',
      firstRoutine,
      firstRoutine,
      'plan',
      'adherence',
      'data',
      'settings',
    ]);

    // Retroceder y finalizar restaura tab, liveWorkout y planTab previos
    tour.prev();
    expect(state.tour?.stepIdx).toBe(TOUR_STEPS.length - 2);
    expect(state.tab).toBe('data');

    tour.next();
    expect(state.tour?.stepIdx).toBe(TOUR_STEPS.length - 1);

    tour.next();
    expect(state.tour).toBeUndefined();
    expect(state.tab).toBe('settings');
    expect(state.liveWorkout).toBe(initialLive);
    expect(state.planTab).toBe('phases');
    expect(hasSeenTour()).toBe(true);
    expect(toasts.at(-1)).toMatch(/Tutorial completado/);
  });

  it('genera sesión demo sintética en memoria si las rutinas están vacías y permite omitir en cualquier momento', () => {
    const emptyRoutinesSettings = {
      ...structuredClone(DEFAULT_SETTINGS),
      routines: { Vacia: [] },
    };
    const emptyState = makeTestState({ tab: 'body', settings: emptyRoutinesSettings });
    const demoLive = buildTourDemoLiveWorkout(emptyState);
    expect(demoLive.day).toBe('Ejemplo');
    expect(demoLive.exercises[0]?.name).toBe('Press de banca');

    const tabs: string[] = [];
    const tour = createTourActions({
      getState: () => emptyState,
      setTab: (tab) => {
        emptyState.tab = tab;
        tabs.push(tab);
      },
      render: () => {},
      toast: () => {},
    });

    tour.start();
    tour.next(); // step 2
    tour.next(); // step 3
    tour.next(); // step 4 (demoLive con rutina sintética)
    expect(emptyState.liveWorkout?.day).toBe('Ejemplo');

    tour.next(); // step 5 (demoRoutine con rutina Push de ejemplo)
    expect(emptyState.tab).toBe('Push');
    expect(emptyState.settings.routines.Push?.length).toBeGreaterThan(0);

    tour.next(); // step 6 (routine-edit mantiene rutina Push de ejemplo)
    expect(emptyState.tab).toBe('Push');
    expect(emptyState.settings.routines.Push?.length).toBeGreaterThan(0);

    tour.skip();
    expect(emptyState.tour).toBeUndefined();
    expect(emptyState.liveWorkout).toBeUndefined();
    expect(emptyState.settings.routines).toEqual({ Vacia: [] });
    expect(emptyState.tab).toBe('body');
    expect(hasSeenTour()).toBe(true);
  });

  it('marca el tutorial como visto al descartar el prompt inicial', () => {
    const state = makeTestState({ activeModal: { type: 'tourPrompt' } });
    const tour = createTourActions({
      getState: () => state,
      setTab: () => {},
      render: () => {},
      toast: () => {},
    });

    tour.dismissPrompt();
    expect(state.activeModal).toBeNull();
    expect(hasSeenTour()).toBe(true);
  });

  it('abre tourPrompt al completar por primera vez el wizard y no lo repite si ya fue completado o visto', async () => {
    const settings = { ...structuredClone(DEFAULT_SETTINGS), onboardingCompleted: false };
    const state = makeTestState({ settings });
    const setStep3Modal = () => {
      state.activeModal = { type: 'wizard', draft: { ...createWizardDraft(state), step: 3 } };
    };
    setStep3Modal();

    const makeWizard = () =>
      createWizardActions({
        getState: () => state,
        getLastRoutine: () => 'Push',
        setLastRoutine: () => {},
        persist: async () => {},
        reload: async () => {
          state.settings = await loadSettings();
        },
        render: () => {},
        syncWorkoutRoutineNames: () => {},
        queueSync: () => {},
        toast: () => {},
        openWizardModal: (draft) => {
          state.activeModal = { type: 'wizard', draft };
        },
        closeWizardModal: () => {
          state.activeModal = null;
        },
      });

    await makeWizard().submitStep();
    expect(state.settings.onboardingCompleted).toBe(true);
    expect(state.activeModal).toEqual({ type: 'tourPrompt' });

    setStep3Modal();
    await makeWizard().submitStep();
    expect(state.activeModal).toBeNull();

    state.settings.onboardingCompleted = false;
    setStep3Modal();
    localStorage.setItem(TOUR_STORAGE_KEY, '1');
    await makeWizard().submitStep();
    expect(state.activeModal).toBeNull();
  });

  it('renderiza anclas data-tour, textos renovados, Ejercicios/Catálogo de ejercicios y overlay sin bg-black/75', () => {
    expect(TOUR_STEPS[5]?.id).toBe('routine-edit');
    expect(TOUR_STEPS[8]?.body).toContain('Importa tus datos');
    expect(PLAN_TABS.find((t) => t.id === 'exercises')?.label).toBe('Ejercicios');
    expect(activeTabTitle(makeTestState({ tab: 'plan', planTab: 'exercises' }))).toBe('Ejercicios');

    const promptHtml = renderToString(h(TourPromptModal, { onStartTour: () => {}, onDismiss: () => {} }));
    expect(promptHtml).toContain('¡Perfil listo!');
    expect(promptHtml).toContain('Empezar tour');
    expect(promptHtml).toContain('Ahora no');

    const step0Html = renderToString(
      h(AppTourOverlay, { stepIdx: 0, onPrev: () => {}, onNext: () => {}, onSkip: () => {} }),
    );
    expect(step0Html).toContain('role="dialog"');
    expect(step0Html).toContain('aria-modal="true"');
    expect(step0Html).toContain(`Paso 1 de ${TOUR_STEPS.length}`);
    expect(step0Html).not.toContain('bg-black/75');
    expect(step0Html).not.toContain('backdrop-blur');

    const lastHtml = renderToString(
      h(AppTourOverlay, {
        stepIdx: TOUR_STEPS.length - 1,
        onPrev: () => {},
        onNext: () => {},
        onSkip: () => {},
      }),
    );
    expect(lastHtml).toContain('Empezar a entrenar');

    const emptyState = makeTestState();
    const demoLiveState = makeTestState({ liveWorkout: buildTourDemoLiveWorkout(emptyState) });
    const homeHtml = renderToString(h(HomeView, { state: emptyState }));
    const pickerHtml = renderToString(h(LiveWorkoutView, { state: emptyState }));
    const liveActiveHtml = renderToString(h(LiveWorkoutView, { state: demoLiveState }));
    const routineHtml = renderToString(h(DayRoutineView, { day: 'Push', state: { ...emptyState, tab: 'Push' } }));
    const planHtml = renderToString(h(PlanView, { state: emptyState, forcedTab: 'exercises' }));
    const adherenceHtml = renderToString(h(AdherenceView, { state: emptyState }));
    const dataHtml = renderToString(h(DataView, { state: emptyState }));
    const settingsHtml = renderToString(h(SettingsView, { state: emptyState }));

    expect(homeHtml).toContain('data-tour="home-main"');
    expect(pickerHtml).toContain('data-tour="train-picker-list"');
    expect(pickerHtml).toContain('data-tour="train-log-btn"');
    expect(liveActiveHtml).toContain('data-tour="live-active-ex"');
    expect(routineHtml).toContain('data-tour="routine-header"');
    expect(routineHtml).toContain('data-tour="routine-exercises"');
    expect(planHtml).toContain('Ejercicios');
    expect(planHtml).toContain('data-tour="plan-catalog-head"');
    expect(adherenceHtml).toContain('data-tour="analytics-main"');
    expect(adherenceHtml).toContain('+ Añadir sueño / pasos de este día');
    expect(adherenceHtml).toContain('Calendario y entrenos');
    expect(adherenceHtml).toContain('Sueño y actividad');
    expect(adherenceHtml).toContain('Media semanal');
    expect(adherenceHtml).toContain('Sesiones recientes (0)');
    expect(adherenceHtml).not.toContain('<canvas');

    const adherenceWellHtml = renderToString(h(AdherenceView, { state: emptyState, initialSection: 'wellbeing' }));
    expect(adherenceWellHtml).toContain('Sueño medio');
    expect(adherenceWellHtml).toContain('Pasos diarios');
    expect(adherenceWellHtml).toContain('Sin datos de sueño');
    expect(adherenceWellHtml).toContain('Sin datos de pasos');
    expect(adherenceWellHtml).not.toContain('<canvas');

    const bodyHtml = renderToString(h(BodyView, { state: emptyState }));
    expect(bodyHtml).toContain('Composición corporal (0 registros)');
    expect(bodyHtml).toContain('Las gráficas de medidas con cinta');
    expect(bodyHtml).toContain('Sin mediciones todavía');
    expect(bodyHtml).not.toContain('<canvas');

    const volumeHtml = renderToString(h(VolumeView, { state: emptyState }));
    expect(volumeHtml).toContain('Rango óptimo');
    expect(volumeHtml).toContain('Series efectivas por músculo y semana');
    expect(volumeHtml).toContain('Sin datos de tendencia');
    expect(volumeHtml).not.toContain('<canvas');
    expect(dataHtml).toContain('data-tour="data-import"');
    expect(settingsHtml).toContain('data-tour="settings-tour"');
    expect(settingsHtml).toContain('Ver tutorial');
  });
});
