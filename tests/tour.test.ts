// @vitest-environment happy-dom
import 'fake-indexeddb/auto';
import { cleanup, render } from '@testing-library/preact';
import { h } from 'preact';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppTourOverlay } from '../src/components/modals/AppTourOverlay';
import { loadSettings, wipeAll } from '../src/lib/db';
import { DEFAULT_SETTINGS } from '../src/lib/seed';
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
import { DayRoutineView } from '../src/views/DayRoutineView';
import { HomeView } from '../src/views/HomeView';
import { LiveWorkoutView } from '../src/views/LiveWorkoutView';
import { SettingsView } from '../src/views/SettingsView';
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
    cleanup();
    vi.unstubAllGlobals();
    await wipeAll();
  });

  it('recorre los 6 pasos, activa entreno demo temporal en paso 3 y restaura todo al cerrar', () => {
    const initialLive = initLiveWorkout(makeTestState(), 'Push');
    const state = makeTestState({
      tab: 'settings',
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
    expect(TOUR_STEPS).toHaveLength(6);
    expect(state.activeModal).toBeNull();
    expect(state.tour?.stepIdx).toBe(0);
    expect(state.tour?.returnTab).toBe('settings');
    expect(state.liveWorkout).toBeUndefined();
    expect(state.tab).toBe('home');

    tour.prev();
    expect(state.tour?.stepIdx).toBe(0);

    // Avanzar paso 1 -> 2 -> 3 (demoLive)
    tour.next();
    expect(state.tour?.stepIdx).toBe(1);
    expect(state.tab).toBe('workout');
    expect(state.liveWorkout).toBeUndefined();

    tour.next();
    expect(state.tour?.stepIdx).toBe(2);
    expect(state.tab).toBe('workout');
    expect(state.liveWorkout).toBeDefined();
    expect(state.liveWorkout?.exercises.length).toBeGreaterThan(0);

    // Paso 4 (rutinas) limpia el demoLive temporal
    tour.next();
    expect(state.tour?.stepIdx).toBe(3);
    expect(state.liveWorkout).toBeUndefined();

    // Avanzar hasta el último paso
    for (let i = 4; i < TOUR_STEPS.length; i += 1) {
      tour.next();
      expect(state.tour?.stepIdx).toBe(i);
    }

    const firstRoutine = Object.keys(state.settings.routines)[0];
    expect(tabs).toEqual(['home', 'workout', 'workout', firstRoutine, 'adherence', 'settings']);

    // Retroceder y finalizar restaura tab y liveWorkout previos
    tour.prev();
    expect(state.tour?.stepIdx).toBe(TOUR_STEPS.length - 2);
    expect(state.tab).toBe('adherence');

    tour.next();
    expect(state.tour?.stepIdx).toBe(TOUR_STEPS.length - 1);

    tour.next();
    expect(state.tour).toBeUndefined();
    expect(state.tab).toBe('settings');
    expect(state.liveWorkout).toBe(initialLive);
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
    tour.next(); // paso 2
    tour.next(); // paso 3 (demoLive con rutina sintética)
    expect(emptyState.liveWorkout?.day).toBe('Ejemplo');

    tour.next(); // paso 4 (demoRoutine con rutina Push de ejemplo)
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

  it('todos los targets de TOUR_STEPS existen en su vista y AppTourOverlay expone diálogo modal accesible', () => {
    const { getByRole } = render(
      h(AppTourOverlay, { stepIdx: 0, onPrev: () => {}, onNext: () => {}, onSkip: () => {} }),
    );
    const dialog = getByRole('dialog');
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    cleanup();

    const emptyState = makeTestState();
    const demoLiveState = makeTestState({ liveWorkout: buildTourDemoLiveWorkout(emptyState) });
    const viewsByStepId: Record<string, () => ReturnType<typeof render>> = {
      home: () => render(h(HomeView, { state: emptyState })),
      'train-picker': () => render(h(LiveWorkoutView, { state: emptyState })),
      'train-live': () => render(h(LiveWorkoutView, { state: demoLiveState })),
      routine: () => render(h(DayRoutineView, { day: 'Push', state: { ...emptyState, tab: 'Push' } })),
      analytics: () => render(h(AdherenceView, { state: emptyState })),
      settings: () => render(h(SettingsView, { state: emptyState })),
    };

    for (const step of TOUR_STEPS) {
      const mount = viewsByStepId[step.id];
      expect(mount, `Falta vista mapeada para el paso ${step.id}`).toBeDefined();
      const { container } = mount();
      expect(container.querySelector(step.selector), `Falta ${step.selector} en ${step.id}`).not.toBeNull();
      cleanup();
    }
  });
});
