import 'fake-indexeddb/auto';
import { h } from 'preact';
import renderToString from 'preact-render-to-string';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppTourOverlay } from '../src/components/modals/AppTourOverlay';
import { TourPromptModal } from '../src/components/modals/TourPromptModal';
import { loadSettings, wipeAll } from '../src/lib/db';
import { DEFAULT_SETTINGS } from '../src/lib/seed';
import { createTourActions } from '../src/store/tourActions';
import { hasSeenTour, TOUR_STEPS, TOUR_STORAGE_KEY } from '../src/store/tourSteps';
import { createWizardActions } from '../src/store/wizardActions';
import { createWizardDraft } from '../src/store/wizardSelectors';
import { AdherenceView } from '../src/views/AdherenceView';
import { DataView } from '../src/views/DataView';
import { DayRoutineView } from '../src/views/DayRoutineView';
import { HomeView } from '../src/views/HomeView';
import { LiveWorkoutView } from '../src/views/LiveWorkoutView';
import { PlanView } from '../src/views/PlanView';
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
    vi.unstubAllGlobals();
    await wipeAll();
  });

  it('recorre los 6 pasos, resuelve la primera rutina o plan y restaura la pestaña origen', () => {
    const state = makeTestState({ tab: 'settings', activeModal: { type: 'tourPrompt' } });
    const tabs: string[] = [];
    const toasts: string[] = [];
    let renders = 0;

    const tour = createTourActions({
      getState: () => state,
      setTab: (tab) => {
        state.tab = tab;
        tabs.push(tab);
        renders += 1;
      },
      render: () => {
        renders += 1;
      },
      toast: (msg) => toasts.push(msg),
    });

    tour.start();
    expect(state.activeModal).toBeNull();
    expect(state.tour).toEqual({ stepIdx: 0, returnTab: 'settings' });
    expect(state.tab).toBe('home');

    tour.prev();
    expect(state.tour?.stepIdx).toBe(0);

    for (let i = 1; i < TOUR_STEPS.length; i += 1) {
      tour.next();
      expect(state.tour?.stepIdx).toBe(i);
    }

    const firstRoutine = Object.keys(state.settings.routines)[0];
    expect(tabs).toEqual(['home', 'workout', firstRoutine, 'adherence', 'data', 'settings']);

    tour.prev();
    expect(state.tour?.stepIdx).toBe(TOUR_STEPS.length - 2);
    expect(state.tab).toBe('data');

    tour.next();
    expect(state.tour?.stepIdx).toBe(TOUR_STEPS.length - 1);

    tour.next();
    expect(state.tour).toBeUndefined();
    expect(state.tab).toBe('settings');
    expect(hasSeenTour()).toBe(true);
    expect(toasts.at(-1)).toMatch(/Tutorial completado/);
    expect(renders).toBeGreaterThan(5);
  });

  it('permite omitir en cualquier momento y sigue rutinas personalizadas', () => {
    const customSettings = {
      ...structuredClone(DEFAULT_SETTINGS),
      routines: { Torso: [{ name: 'Press de banca', sets: 4, reps: 8 }] },
      routineMeta: { Torso: { color: '#2DD4BF' } },
    };
    const state = makeTestState({ tab: 'body', settings: customSettings });
    const tabs: string[] = [];

    const tour = createTourActions({
      getState: () => state,
      setTab: (tab) => {
        state.tab = tab;
        tabs.push(tab);
      },
      render: () => {},
      toast: () => {},
    });

    tour.start();
    tour.next();
    tour.next();
    expect(tabs.at(-1)).toBe('Torso');

    tour.skip();
    expect(state.tour).toBeUndefined();
    expect(state.tab).toBe('body');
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

  it('renderiza TourPromptModal, AppTourOverlay y todas las anclas data-tour en vistas vacías y Ajustes', () => {
    const promptHtml = renderToString(h(TourPromptModal, { onStartTour: () => {}, onDismiss: () => {} }));
    expect(promptHtml).toContain('¡Perfil listo!');
    expect(promptHtml).toContain('recorrido rápido');
    expect(promptHtml).toContain('Empezar tour');
    expect(promptHtml).toContain('Ahora no');

    const step0Html = renderToString(
      h(AppTourOverlay, { stepIdx: 0, onPrev: () => {}, onNext: () => {}, onSkip: () => {} }),
    );
    expect(step0Html).toContain('role="dialog"');
    expect(step0Html).toContain('aria-modal="true"');
    expect(step0Html).toContain(`Paso 1 de ${TOUR_STEPS.length}`);
    expect(step0Html).toContain('Siguiente');
    expect(step0Html).toContain('Omitir');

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
    const homeHtml = renderToString(h(HomeView, { state: emptyState }));
    const trainHtml = renderToString(h(LiveWorkoutView, { state: emptyState }));
    const routineHtml = renderToString(h(DayRoutineView, { day: 'Push', state: { ...emptyState, tab: 'Push' } }));
    const planHtml = renderToString(h(PlanView, { state: emptyState }));
    const adherenceHtml = renderToString(h(AdherenceView, { state: emptyState }));
    const dataHtml = renderToString(h(DataView, { state: emptyState }));
    const settingsHtml = renderToString(h(SettingsView, { state: emptyState }));

    expect(homeHtml).toContain('data-tour="home-main"');
    expect(trainHtml).toContain('data-tour="train-picker"');
    expect(routineHtml).toContain('data-tour="routine-main"');
    expect(planHtml).toContain('data-tour="routine-main"');
    expect(adherenceHtml).toContain('data-tour="analytics-main"');
    expect(dataHtml).toContain('data-tour="data-import"');
    expect(settingsHtml).toContain('data-tour="settings-tour"');
    expect(settingsHtml).toContain('Ver tutorial');
  });
});
